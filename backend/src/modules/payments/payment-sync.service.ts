/*
 * modules/payments 폴더는 계약 대금의 주문·승인과 환불을 처리하고 지출·수익·정산 내역을 제공한다.
 * 이 파일은 웹훅이나 관리자 요청으로 토스에서 확인한 상태를 보관·승인·환불 기록과 대조하고 처리 이력을 저장한다.
 */

import type { Payment } from '../../generated/prisma/client.js';
import { getProvider, lookupToss } from '../../integrations/toss/toss.client.js';
import type { TossResponse } from '../../integrations/toss/toss.types.js';
import { prisma, withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { getOrder, markPaymentCheck, verifyTossResult } from './order.service.js';
import { isFullyCanceled, isFullyPaid, isUnpaid, resolveStatus } from './payment.rules.js';
import { finalize } from './payment.service.js';
import { recordRefundResult } from './refund.service.js';

/**
 * 결제와 환불 단계에 맞게 토스의 잔액과 상태를 대조한다. 부분 취소나 잔액 차이가 있으면 처리를 보류한다.
 * 정상 대조로 일시적인 경고만 해제한다. 아직 결과를 받지 못한 취소와 과거 불일치 기록은 그대로 둔다.
 */
async function checkBalance(userId: string, order: Payment, result: TossResponse) {
  const shouldBePaid = ['HELD', 'RELEASED', 'REFUND_PENDING'].includes(order.status);
  const shouldBeUnpaid = ['FAILED', 'EXPIRED'].includes(order.status);
  const unexpectedBalance = result.status === 'DONE' && !isFullyPaid(result, order.amount);
  if (
    result.status === 'PARTIAL_CANCELED' ||
    (result.status === 'CANCELED' && !isFullyCanceled(result)) ||
    unexpectedBalance ||
    (shouldBePaid && result.status !== 'DONE') ||
    (shouldBeUnpaid && !isUnpaid(result)) ||
    (order.status === 'REFUNDED' && !isFullyCanceled(result))
  ) {
    await markPaymentCheck(userId, order, 'PG_MISMATCH');
    throw new AppError(502, '토스 결제 상태나 잔액이 주문과 일치하지 않습니다.');
  }
  if (order.checkReason === 'CANCEL_IN_PROGRESS' || order.checkReason === 'CANCEL_UNKNOWN') return;
  if (shouldBePaid || shouldBeUnpaid || order.status === 'REFUNDED')
    await markPaymentCheck(userId, order, null);
}

/**
 * 주문 번호와 결제 키로 의뢰인을 찾지 못하면 종료한다. 확인한 상태에 따라 전액 환불을 기록하거나 승인 결과와 잔액을 대조한다.
 * 웹훅과 관리자 재조회는 여기서 만난다. 수신한 알림은 조회의 계기로만 쓰고
 * 실제 결제 상태는 토스에서 다시 받아 주문 번호·금액·결제 키를 대조한 뒤 반영한다.
 */
export async function syncToss(orderId: string, paymentKey: string) {
  if (getProvider() !== 'TOSS') throw new AppError(503, '토스 결제를 사용할 수 없습니다.');
  // 웹훅에는 브라우저 로그인 세션이 없다. DB에 저장된 주문 번호와 결제 키가 함께 맞아야 조회에 쓸 의뢰인 ID를 얻는다.
  const [lookup] = await prisma.$queryRaw<
    { owner: string | null }[]
  >`SELECT wb_toss_owner(${orderId}::text,${paymentKey}::text) AS owner`;
  if (!lookup?.owner) return;
  const userId = lookup.owner;
  const order = await getOrder(userId, orderId);
  const response = await lookupToss(orderId).catch(() => null);
  const result = await verifyTossResult(userId, order, response);
  // 같은 주문·상태·토스 거래에 같은 키를 부여해 알림이 반복되어도 처리 이력이 중복되지 않게 한다.
  const key = ['sync', order.id, result.status, result.lastTransactionKey ?? ''].join(':');
  if (isFullyCanceled(result) && order.heldAt) {
    // 담당자가 먼저 환불을 확정했으면 조회 오류 표시만 해제하고 같은 취소를 별도 사건으로 추가하지 않는다.
    if (order.status === 'REFUNDED') await markPaymentCheck(userId, order, null);
    else await recordRefundResult(userId, order, true, key);
    return;
  }
  await checkBalance(userId, order, result);
  // 승인 요청을 보낸 뒤 응답을 아직 못 받았거나 결과가 불확실한 주문만 이 경로에서 승인 결과를 확정한다.
  if (['CONFIRMING', 'UNKNOWN'].includes(order.status)) {
    const resolved = await finalize(
      userId,
      order,
      resolveStatus({ orderId, paymentKey, amount: order.amount }, result),
    );
    // 토스 조회 중에 승인 요청이 먼저 끝날 수 있다. 계약 잠금 안에서 확인한 최신 주문도 취소 대상인지 본다.
    if (
      isFullyCanceled(result) &&
      ['HELD', 'REFUND_PENDING', 'RELEASED', 'REFUNDED'].includes(resolved.status)
    ) {
      await recordRefundResult(userId, order, true, key);
      return;
    }
    if (resolved.status === 'UNKNOWN') throw new AppError(503, 'PG 상태를 다시 확인해야 합니다.');
  }
  await withActor(userId, (tx) =>
    tx.paymentEvent.createMany({
      data: [{ id: key, paymentId: order.id, result: result.status }],
      skipDuplicates: true,
    }),
  );
}
