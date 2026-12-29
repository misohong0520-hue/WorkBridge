/*
 * modules/payments는 주문과 보관 대금, 정산 및 전액 환불을 관리한다.
 * 이 파일은 담당자의 처리 요청을 검증하고 결제사와 대조한 결과를 환불 이력 서비스에 전달한다.
 */

import type { Payment } from '../../generated/prisma/client.js';
import {
  cancelToss,
  getProvider,
  lookupToss,
  TossApprovalRejected,
} from '../../integrations/toss/toss.client.js';
import type { TossResponse } from '../../integrations/toss/toss.types.js';
import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { markPaymentCheck, verifyTossResult } from './order.service.js';
import { canProcessRefund, requirePaymentAccess } from './payment.access.js';
import { isFullyCanceled, isFullyPaid } from './payment.rules.js';
import { recordRefundResult } from './refund.service.js';

// 취소 요청과 조회의 제한 시간은 각각 10초다. 응답을 기다리는 중에는 같은 주문을 다시 취소하지 않는다.
const cancelWaitMs = 60_000;

/** 환불 권한과 주문 조건을 확인하고 의뢰인의 직접 처리를 막는다. 담당자가 처리를 시작하거나 재시도할 때 감사 기록을 남긴다. */
function prepareRefund(actorId: string, refundId: string) {
  return withActor(actorId, async (tx) => {
    await requirePaymentAccess(tx, 'REFUNDS');
    const current = await tx.refund.findUnique({
      where: { id: refundId },
      include: { payment: { include: { contract: { select: { clientId: true } } } } },
    });
    if (!current) throw new AppError(404, '처리할 환불을 찾을 수 없습니다.');
    const { payment } = current;
    const isOwner = payment.contract.clientId === actorId;
    if (isOwner) throw new AppError(403, '자신의 결제는 직접 처리할 수 없습니다.');
    if (
      !canProcessRefund(payment, isOwner, getProvider()) ||
      payment.amount !== current.amount ||
      !payment.paymentKey
    )
      throw new AppError(409, '이미 처리 중이거나 결제 상태를 다시 확인해야 하는 주문입니다.');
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

/** 현재 환불과 결제 상태가 그대로일 때만 요청 한 건에 취소를 맡긴다. 외부 통신 전 DB 잠금을 해제한다. */
async function reserveCancellation(ownerId: string, order: Payment, refundId: string) {
  const [reserved] = await withActor(ownerId, (tx) =>
    tx.payment.updateManyAndReturn({
      where: {
        id: order.id,
        status: 'REFUND_PENDING',
        checkReason: order.checkReason,
        updatedAt: order.updatedAt,
        refunds: { some: { id: refundId, status: 'PROCESSING' } },
      },
      data: { checkReason: 'CANCEL_IN_PROGRESS', retryAt: new Date(Date.now() + cancelWaitMs) },
    }),
  );
  if (!reserved) throw new AppError(409, '환불 상태가 바뀌었습니다. 주문을 다시 확인해 주세요.');
  return reserved;
}

/** 재시도 전 전액 보관을 확인한다. 이미 취소됐으면 결과만 복구하고 조회 실패나 잔액 차이가 있으면 취소를 보내지 않는다. */
async function checkBeforeRetry(ownerId: string, order: Payment, eventId: string) {
  const result = await lookupToss(order.orderId).catch(() => null);
  if (!result) {
    await markPaymentCheck(ownerId, order, 'CANCEL_UNKNOWN', 'CANCEL');
    return { status: 'PROCESSING' };
  }
  await verifyTossResult(ownerId, order, result, 'CANCEL');
  if (isFullyCanceled(result)) return recordRefundResult(ownerId, order, true, eventId);
  if (!isFullyPaid(result, order.amount)) {
    await markPaymentCheck(ownerId, order, 'PG_MISMATCH', 'CANCEL');
    throw new AppError(502, '토스 결제 상태나 잔액이 주문과 일치하지 않습니다.');
  }
  return null;
}

/** 모의 주문은 즉시 환불하고 토스 주문은 취소 결과를 대조한다. 전액 취소와 명시적 실패 중 어느 쪽도 확정할 수 없으면 처리 중으로 둔다. */
export async function processRefund(actorId: string, refundId: string) {
  const refund = await prepareRefund(actorId, refundId);
  const ownerId = refund.payment.contract.clientId;

  const eventId = 'refund:' + refund.id;
  if (refund.payment.provider === 'MOCK')
    return recordRefundResult(ownerId, refund.payment, true, eventId);
  // 첫 요청이 유실되었거나 서버가 중단됐다면 취소를 반복하기 전에 먼저 기존 결과를 조회한다.
  if (refund.status === 'PROCESSING') {
    const recovered = await checkBeforeRetry(ownerId, refund.payment, eventId);
    if (recovered) return recovered;
    // 조회를 기다리는 동안 담당자가 바뀌었을 수 있다. 새 취소를 보내기 전에 현재 권한을 다시 확인한다.
    await withActor(actorId, (tx) => requirePaymentAccess(tx, 'REFUNDS'));
  }
  // 조회 도중 웹훅이 환불을 확정하거나 다른 담당자가 먼저 취소를 요청했을 수 있다.
  const order = await reserveCancellation(ownerId, refund.payment, refund.id);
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
    await markPaymentCheck(ownerId, order, 'CANCEL_UNKNOWN', 'CANCEL');
    return { status: 'PROCESSING' };
  }
  await verifyTossResult(ownerId, order, result, 'CANCEL');
  if (isFullyCanceled(result)) return recordRefundResult(ownerId, order, true, eventId);
  // 취소 거절 응답에 더해 재조회에서도 원래 승인액이 전부 남아 있어야 HELD로 복귀한다. 통신 오류만으로는 실패를 확정할 수 없다.
  const fullyPaid = isFullyPaid(result, order.amount);
  if (rejected && fullyPaid) return recordRefundResult(ownerId, order, false, eventId);
  const reason = fullyPaid ? 'CANCEL_UNKNOWN' : 'PG_MISMATCH';
  await markPaymentCheck(ownerId, order, reason, 'CANCEL');
  return { status: 'PROCESSING' };
}
