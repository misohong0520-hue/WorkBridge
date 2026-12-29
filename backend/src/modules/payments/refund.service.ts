/*
 * modules/payments 폴더는 계약 대금의 주문·승인과 환불을 처리하고 지출·수익·정산 내역을 제공한다.
 * 이 파일은 정산 전 전액 환불을 접수하고 별도 담당자의 권한을 확인한다. 결제사 결과에 맞춰 대금·계약·공고 상태를 함께 변경한다.
 */

import type { Payment, Prisma } from '../../generated/prisma/client.js';
import {
  cancelToss,
  getProvider,
  lookupToss,
  TossApprovalRejected,
} from '../../integrations/toss/toss.client.js';
import type { TossResponse } from '../../integrations/toss/toss.types.js';
import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { updateContract } from '../contracts/contract.transaction.js';
import { getOrder, markPaymentCheck, verifyTossResult } from './order.service.js';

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
    if (
      current.status !== 'HELD' ||
      current.checkReason ||
      contract.amount !== payment.amount ||
      !['ACTIVE', 'DELIVERED', 'REVISION_REQUESTED'].includes(contract.status)
    )
      throw new AppError(409, '정산 전인 결제 건만 환불할 수 있습니다.');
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
    // 이전 시도의 실패 응답이 늦게 도착해 새 환불 요청을 취소하지 않도록 요청 ID를 대조한다.
    if (!refunded && (!refund || eventId !== 'refund:' + refund.id))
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

/** 환불 권한과 주문 조건을 확인하고 의뢰인의 직접 처리를 막는다. 담당자가 처리를 시작하거나 재시도할 때 감사 기록을 남긴다. */
function prepareRefund(actorId: string, refundId: string) {
  return withActor(actorId, async (tx) => {
    const current = await tx.refund.findUnique({
      where: { id: refundId },
      include: { payment: { include: { contract: { select: { clientId: true } } } } },
    });
    if (!current) throw new AppError(404, '처리할 환불을 찾을 수 없습니다.');
    const { payment } = current;
    // 경로에서 권한을 검사했더라도 처리 시점에 권한이 회수됐을 수 있어 DB에서 다시 확인한다.
    const [grant] = await tx.$queryRaw<
      { allowed: boolean }[]
    >`SELECT wb_has_permission('REFUNDS') AS allowed`;
    if (!grant?.allowed) throw new AppError(403, '환불 처리 권한이 없습니다.');
    if (payment.contract.clientId === actorId)
      throw new AppError(403, '자신의 결제는 직접 처리할 수 없습니다.');
    if (
      payment.status !== 'REFUND_PENDING' ||
      payment.amount !== current.amount ||
      !payment.paymentKey ||
      payment.provider !== getProvider()
    )
      throw new AppError(409, '환불 가능한 주문인지 확인해 주세요.');
    // 먼저 접수 상태를 바꾼 요청이 처리를 시작한다. 이미 처리 중인 건은 같은 환불 ID로 다시 확인할 수 있다.
    if (current.status === 'REQUESTED') {
      const ready = await tx.refund.updateMany({
        where: { id: refundId, status: 'REQUESTED' },
        data: { status: 'PROCESSING' },
      });
      if (!ready.count) throw new AppError(409, '이미 처리 중인 환불입니다.');
    } else if (current.status !== 'PROCESSING') throw new AppError(409, '처리된 환불입니다.');
    await tx.auditEntry.create({
      data: { actorId, targetId: refundId, action: 'REFUND:PROCESS', reason: current.reason },
    });
    return { ...current, paymentKey: payment.paymentKey };
  });
}

/** 모의 주문은 즉시 환불하고 토스 주문은 취소 결과를 대조한다. 전액 취소와 명시적 실패 중 어느 쪽도 확정할 수 없으면 처리 중으로 둔다. */
export async function processRefund(actorId: string, refundId: string) {
  const refund = await prepareRefund(actorId, refundId);
  const order = refund.payment;
  const ownerId = order.contract.clientId;

  const eventId = 'refund:' + refund.id;
  if (order.provider === 'MOCK') return recordRefundResult(ownerId, order, true, eventId);
  // 취소 응답이 끊겨도 이미 환불됐을 수 있다. 재시도할 때도 같은 환불 ID를 보내 중복 취소를 막는다.
  let result: TossResponse | null = null;
  let rejected = false;
  try {
    result = await cancelToss(refund.paymentKey, refund.reason, refund.id);
  } catch (error) {
    rejected = error instanceof TossApprovalRejected;
    result = await lookupToss(order.orderId).catch(() => null);
  }
  if (!result) {
    await markPaymentCheck(ownerId, order, 'CANCEL_UNKNOWN');
    return { status: 'PROCESSING' };
  }
  await verifyTossResult(ownerId, order, result);
  if (result.status === 'CANCELED' && result.balanceAmount === 0)
    return recordRefundResult(ownerId, order, true, eventId);
  // 취소 거절 응답에 더해 재조회에서도 원래 승인액이 전부 남아 있어야 HELD로 복귀한다. 통신 오류만으로는 실패를 확정할 수 없다.
  if (rejected && result.status === 'DONE' && result.balanceAmount === order.amount)
    return recordRefundResult(ownerId, order, false, eventId);
  await markPaymentCheck(ownerId, order, 'CANCEL_UNKNOWN');
  return { status: 'PROCESSING' };
}
