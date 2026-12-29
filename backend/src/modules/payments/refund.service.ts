/*
 * modules/payments 폴더는 계약 대금의 주문·승인과 환불을 처리하고 지출·수익·정산 내역을 제공한다.
 * 이 파일은 의뢰인의 환불을 접수하고, 담당자나 웹훅이 확인한 결과에 따라 대금·계약·공고 상태를 함께 변경한다.
 */

import type { Payment, Prisma } from '../../generated/prisma/client.js';
import { getProvider } from '../../integrations/toss/toss.client.js';
import { AppError } from '../../middleware/error.middleware.js';
import { updateContract } from '../contracts/contract.transaction.js';
import { getOrder } from './order.service.js';
import { canRequestRefund } from './payment.access.js';

type Tx = Prisma.TransactionClient;

/** 해당 계약에서 확인이 끝난 보관 대금을 찾는다. 환불 중이거나 결제사 대조가 필요하면 후속 작업을 막는다. */
export async function requireFunds(tx: Tx, id: string) {
  const payment = await tx.payment.findFirst({ where: { contractId: id, status: 'HELD' } });
  if (!payment || payment.checkReason)
    throw new AppError(409, '대금 보관 상태가 변경되었거나 결제사 확인이 필요합니다.');
  return payment;
}

/** 의뢰인의 정산 전 주문에 전액 환불을 접수하고 양측에 알린다. 실패하지 않은 기존 요청이 있으면 그 상태를 반환한다. */
export async function requestRefund(userId: string, orderId: string, reason: string) {
  const payment = await getOrder(userId, orderId);
  return updateContract(payment.contractId, userId, async (tx, contract) => {
    const current = await tx.payment.findUniqueOrThrow({ where: { id: payment.id } });
    const last = await tx.refund.findFirst({
      where: { paymentId: payment.id, status: { not: 'FAILED' } },
    });
    if (last) return { result: { status: last.status } };
    // 결제 방식이 달라졌다면 담당자도 취소할 수 없다. 처리할 수 없는 새 요청으로 거래를 멈추지 않는다.
    if (!canRequestRefund(current, contract, getProvider()))
      throw new AppError(409, '현재 결제 방식과 일치하는 정산 전 보관 건만 환불할 수 있습니다.');
    // 화면에서는 사유만 받는다. 부분 환불은 지원하지 않으므로 환불액은 서버가 원래 결제액으로 채운다.
    const refund = await tx.refund.create({
      data: { paymentId: payment.id, requestedBy: userId, amount: payment.amount, reason },
    });
    // 보관 상태를 환불 대기로 바꿔 같은 거래의 납품과 정산이 더 진행되지 않도록 한다.
    await tx.payment.update({ where: { id: payment.id }, data: { status: 'REFUND_PENDING' } });
    return {
      result: { status: refund.status },
      notice: {
        both: true,
        type: 'REFUND_REQUEST',
        title: '환불 요청 접수',
        message: '담당자 확인 중에는 납품과 정산이 중지됩니다.',
        eventKey: 'refund:' + refund.id,
      },
    };
  });
}

/**
 * 전액 취소가 확인되면 거래를 환불로 종료한다. 취소 실패가 확인되면 결제만 보관 상태로 되돌리고 양측에 결과를 알린다.
 * 결제사에서 먼저 취소한 경우에는 환불 요청이 없어도 전액 취소 이력을 남긴다.
 */
export async function recordRefundResult(
  ownerId: string,
  order: Payment,
  refunded: boolean,
  eventId: string,
) {
  return updateContract(order.contractId, ownerId, async (tx, contract) => {
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: order.id } });
    if (payment.status === 'REFUNDED') return { result: { status: 'REFUNDED' } };
    // 이미 정산되는 등 현재 상태가 환불 결과와 충돌하면 거래를 덮어쓰지 않고 대조할 이력을 남긴다.
    if (payment.status !== 'REFUND_PENDING' && !(refunded && payment.status === 'HELD')) {
      await tx.paymentEvent.createMany({
        data: [{ id: eventId, paymentId: order.id, result: 'MISMATCH' }],
        skipDuplicates: true,
      });
      return { result: { status: 'MISMATCH' } };
    }
    let refund = await tx.refund.findFirst({
      where: { paymentId: order.id, status: { in: ['REQUESTED', 'PROCESSING'] } },
    });
    // 이전 시도의 거절이 늦게 도착해 새 환불 요청이나 그 사이 확인한 잔액 차이를 덮어쓰지 않도록 한다.
    if (
      !refunded &&
      (!refund ||
        eventId !== 'refund:' + refund.id ||
        payment.updatedAt.getTime() !== order.updatedAt.getTime() ||
        payment.checkReason !== order.checkReason)
    )
      return { result: { status: 'MISMATCH' } };
    if (!refund)
      refund = await tx.refund.create({
        data: {
          paymentId: order.id,
          requestedBy: ownerId,
          amount: order.amount,
          reason: '토스 결제 전액 취소 확인',
        },
      });
    const status = refunded ? 'REFUNDED' : 'FAILED';
    await tx.refund.update({ where: { id: refund.id }, data: { status, processedAt: new Date() } });
    await tx.payment.update({
      where: { id: order.id },
      data: { status: refunded ? 'REFUNDED' : 'HELD', checkReason: null, retryAt: null },
    });
    if (refunded) {
      await tx.contract.update({ where: { id: contract.id }, data: { status: 'REFUNDED' } });
      await tx.project.update({ where: { id: contract.projectId }, data: { status: 'REFUNDED' } });
    }
    await tx.paymentEvent.createMany({
      data: [{ id: eventId, paymentId: order.id, result: status }],
      skipDuplicates: true,
    });
    return {
      result: { status },
      notice: {
        both: true,
        type: 'REFUND_' + status,
        title: refunded ? '전액 환불 완료' : '환불 실패',
        message: refunded ? '환불로 거래를 종료했습니다.' : '대금 보관 상태로 돌아갔습니다.',
        eventKey: 'refund-result:' + refund.id,
      },
    };
  });
}
