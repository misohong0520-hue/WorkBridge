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
import { resolveStatus } from './payment.rules.js';
import { finalize } from './payment.service.js';
import { recordRefundResult } from './refund.service.js';

/**
 * 보관 중인 주문은 토스에서도 승인이 완료되어야 한다. 일치하면 기존 확인 사유를 지우고, 불일치하면 사유를 남긴 뒤 중단한다.
 * 부분 취소나 잔액 차이가 있으면 자동 정산을 보류한다. 전액 취소는 이 검사 전에 따로 처리한다.
 */
async function checkBalance(userId: string, order: Payment, result: TossResponse) {
  if (
    result.status === 'PARTIAL_CANCELED' ||
    (result.status === 'DONE' &&
      result.balanceAmount !== undefined &&
      result.balanceAmount !== order.amount)
  ) {
    await markPaymentCheck(userId, order, 'PG_MISMATCH');
    throw new AppError(502, '토스 잔액이 주문과 일치하지 않습니다.');
  }
  if (order.status === 'HELD') {
    if (result.status !== 'DONE') {
      await markPaymentCheck(userId, order, 'PG_MISMATCH');
      throw new AppError(502, '대금 보관 상태를 대조할 수 없습니다.');
    }
    await markPaymentCheck(userId, order, null);
  }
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
  if (result.status === 'CANCELED' && result.balanceAmount === 0 && order.heldAt) {
    await recordRefundResult(userId, order, true, key);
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
    if (resolved.status === 'UNKNOWN') throw new AppError(503, 'PG 상태를 다시 확인해야 합니다.');
  }
  await withActor(userId, (tx) =>
    tx.paymentEvent.createMany({
      data: [{ id: key, paymentId: order.id, result: result.status }],
      skipDuplicates: true,
    }),
  );
}
