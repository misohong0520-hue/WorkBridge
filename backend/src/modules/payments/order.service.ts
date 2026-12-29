/*
 * modules/payments 폴더는 계약 대금의 주문·승인과 환불을 처리하고 지출·수익·정산 내역을 제공한다.
 * 이 파일은 계약별 결제 주문을 만들거나 기존 주문을 돌려준다. 토스 조회 결과가 맞지 않으면 재확인할 사유와 시각을 남긴다.
 */

import { randomUUID } from 'node:crypto';

import type { Payment } from '../../generated/prisma/client.js';
import { getProvider, lookupToss } from '../../integrations/toss/toss.client.js';
import type { TossResponse } from '../../integrations/toss/toss.types.js';
import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { updateContract } from '../contracts/contract.transaction.js';
import { isExpired, isUnpaid, matchesOrder, validateOrder } from './payment.rules.js';

/** 주문 번호와 금액, 결제 방식, 상태, 계약 ID만 골라 응답한다. 결제 키는 서버에 남긴다. */
export function publicOrder(order: Payment) {
  const { orderId, amount, provider, status, contractId } = order;
  return { orderId, amount, provider, status, contractId };
}

/** 주문 번호와 계약의 의뢰인 ID가 모두 일치하는 주문을 찾는다. 타인의 주문과 없는 주문은 모두 404로 처리한다. */
export async function getOrder(userId: string, orderId: string) {
  const order = await withActor(userId, (tx) =>
    tx.payment.findFirst({ where: { orderId, contract: { clientId: userId } } }),
  );
  if (!order) throw new AppError(404, '주문 정보가 없습니다.');
  return order;
}

/** 만료된 토스 주문을 교체하기 전 결제 여부를 조회한다. 조회에 실패하거나 기존 결제가 진행 중일 수 있으면 교체를 막는다. */
async function ensureUnpaid(order: Payment) {
  if (order.provider === 'MOCK') return;
  // 조회에 실패했다고 결제가 없었다고 판단하지 않는다. 이전 주문의 상태를 모른 채 새로 만들면 이중 결제 위험이 있다.
  const result = await lookupToss(order.orderId).catch(() => {
    throw new AppError(502, '기존 주문 상태를 확인할 수 없습니다. 잠시 후 다시 시도해 주세요.');
  });
  if (result && (!matchesOrder(order, result) || !isUnpaid(result))) {
    throw new AppError(409, '진행 중인 결제 요청을 확인해 주세요.');
  }
}

/** 서명한 계약의 의뢰인에게 유효한 기존 주문을 반환하거나 계약 전액으로 새 주문을 만든다. */
export async function createOrder(userId: string, id: string) {
  const provider = getProvider();
  const previous = await withActor(userId, (tx) =>
    tx.payment.findFirst({
      where: { contractId: id, contract: { clientId: userId }, status: 'READY' },
    }),
  );
  const expired = previous && isExpired(previous) ? previous : null;
  if (expired) await ensureUnpaid(expired);
  // 결제사 조회 중 다른 요청이 주문을 바꿀 수 있다. 계약을 잠근 뒤 현재 주문과 앞서 확인한 주문의 ID를 비교한다.
  return updateContract(id, userId, async (tx, contract) => {
    const amount = validateOrder(contract, userId);
    const current = await tx.payment.findFirst({
      where: { contractId: id, status: { notIn: ['FAILED', 'EXPIRED'] } },
    });
    if (current) {
      // 결제창을 열기 전 모의 주문만 즉시 교체하고 토스 주문은 조회 없이 폐기하지 않는다.
      const replaceMock =
        current.provider === 'MOCK' && current.status === 'READY' && provider === 'TOSS';
      if (!replaceMock && !isExpired(current)) return { result: publicOrder(current) };
      if (!replaceMock && current.id !== expired?.id)
        throw new AppError(409, '주문이 변경되었습니다. 다시 시도해 주세요.');
      await tx.payment.update({ where: { id: current.id }, data: { status: 'EXPIRED' } });
    }
    const order = await tx.payment.create({
      data: { amount, contractId: id, provider, orderId: 'wb_' + randomUUID() },
    });
    return { result: publicOrder(order) };
  });
}

type CheckSource = 'SYNC' | 'CANCEL';

/** 확인이 필요하면 사유와 1분 뒤 재시도 시각을 저장한다. 문제가 풀리면 두 필드를 함께 비운다. */
export async function markPaymentCheck(
  userId: string,
  order: Payment,
  reason: 'PG_MISMATCH' | 'LOOKUP_FAILED' | 'CANCEL_UNKNOWN' | null,
  source: CheckSource = 'SYNC',
) {
  if (!reason && !order.checkReason) return;
  // 별도 웹훅이나 관리자 조회 오류가 취소 대기 표시를 지우면 다른 담당자가 취소를 또 보낼 수 있다.
  if (
    source === 'SYNC' &&
    order.checkReason === 'CANCEL_IN_PROGRESS' &&
    order.retryAt &&
    order.retryAt > new Date()
  )
    return;
  if (reason === 'LOOKUP_FAILED' && order.checkReason === 'PG_MISMATCH') return;
  await updateContract(order.contractId, userId, async (tx) => {
    // 승인 응답과 잔액 불일치 통지가 겹친 경우에만 잠금 안에서 최신 주문을 다시 읽는다.
    // 승인 전에는 결과를 보류하고, 그사이 보관이 확정됐다면 승인 기록은 남기되 납품과 정산을 막는다.
    const pendingMismatch = reason === 'PG_MISMATCH' && ['CONFIRMING', 'UNKNOWN'].includes(order.status);
    const current = pendingMismatch
      ? await tx.payment.findUniqueOrThrow({ where: { id: order.id } })
      : order;
    if (pendingMismatch && !['CONFIRMING', 'UNKNOWN', 'HELD'].includes(current.status))
      return { result: false };
    // 조회 이후 다른 작업이 상태를 바꾼 경우 오래된 결과로 덮어쓰지 않는다.
    await tx.payment.updateMany({
      where: {
        id: current.id,
        status: current.status,
        updatedAt: current.updatedAt,
        checkReason: current.checkReason,
      },
      data: {
        status: pendingMismatch && current.status === 'CONFIRMING' ? 'UNKNOWN' : undefined,
        checkReason: reason,
        retryAt: reason ? new Date(Date.now() + 60_000) : null,
      },
    });
    return { result: true };
  });
}

/** 토스 응답의 주문 번호·원화 총액·결제 키가 일치할 때만 응답을 넘긴다. 응답 누락과 값 불일치는 따로 기록하고 처리를 멈춘다. */
export async function verifyTossResult(
  userId: string,
  order: Payment,
  response: TossResponse | null,
  source: CheckSource = 'SYNC',
) {
  if (response && matchesOrder(order, response) && response.paymentKey === order.paymentKey) {
    return response;
  }
  await markPaymentCheck(userId, order, response ? 'PG_MISMATCH' : 'LOOKUP_FAILED', source);
  throw new AppError(502, '토스 주문과 저장된 금액을 대조할 수 없습니다.');
}
