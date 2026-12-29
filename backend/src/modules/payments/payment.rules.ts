/*
 * modules/payments 폴더는 계약 대금의 주문·승인과 환불을 처리하고 지출·수익·정산 내역을 제공한다.
 * 이 파일은 주문 자격과 만료 시점, 승인 요청의 금액·결제 키, 토스 응답을 검사해 서버가 저장할 결제 상태를 결정한다.
 */

import type { Contract, Payment, PaymentStatus } from '../../generated/prisma/client.js';
import type { PaymentRequest, TossResponse } from '../../integrations/toss/toss.types.js';
import { AppError } from '../../middleware/error.middleware.js';

const readyDuration = 30 * 60 * 1000;

/** 결제 대기 중인 주문은 생성한 지 30분이 되는 시점부터 만료된 것으로 판단한다. */
export function isExpired(order: Pick<Payment, 'createdAt' | 'status'>, now = Date.now()) {
  return order.status === 'READY' && now - order.createdAt.getTime() >= readyDuration;
}

/** 서명이 끝나고 금액이 정해진 계약의 의뢰인만 결제할 수 있다. 검사를 통과하면 주문에 사용할 계약 금액을 반환한다. */
export function validateOrder(
  contract: Pick<Contract, 'clientId' | 'amount' | 'status'>,
  userId: string,
) {
  if (contract.clientId !== userId) throw new AppError(403, '의뢰인만 결제할 수 있습니다.');
  if (contract.status !== 'SIGNED' || !contract.amount)
    throw new AppError(409, '양측 서명 완료 후 결제할 수 있습니다.');
  return contract.amount;
}

/** 승인 요청의 주문 번호와 금액을 저장한 주문·계약과 대조한다. 이미 확보한 결제 키가 다르거나 모의 결제 키가 잘못되면 거부한다. */
export function validatePayment(
  input: PaymentRequest,
  order: Pick<Payment, 'amount' | 'orderId' | 'paymentKey' | 'provider'>,
  contractAmount: number | null,
) {
  if (
    order.orderId !== input.orderId ||
    order.amount !== input.amount ||
    order.amount !== contractAmount
  ) {
    throw new AppError(400, '주문 금액이 계약 금액과 다릅니다.');
  }
  if (order.paymentKey !== null && input.paymentKey !== order.paymentKey)
    throw new AppError(409, '다른 결제 요청이 있습니다.');
  if (order.provider === 'MOCK' && input.paymentKey !== 'mock_' + order.orderId) {
    throw new AppError(400, '결제 요청 정보를 확인해 주세요.');
  }
}

/** 토스가 알려 준 주문 번호와 총액이 저장한 값과 일치하고 통화가 원화인지 확인한다. */
export function matchesOrder(order: Pick<Payment, 'orderId' | 'amount'>, result: TossResponse) {
  return (
    result.orderId === order.orderId && result.totalAmount === order.amount && result.currency === 'KRW'
  );
}

/** 승인과 재조회, 환불 재시도에서 같은 기준으로 전액 보관을 확인한다. 잔액이 빠졌다면 보관을 확정하지 않는다. */
export function isFullyPaid(result: TossResponse, amount: number) {
  return result.status === 'DONE' && result.balanceAmount === amount;
}

/** 전액 취소 여부는 토스의 취소 상태와 남은 금액을 함께 확인한다. 잔액이 없다는 응답과 잔액 누락을 구분한다. */
export function isFullyCanceled(result: TossResponse) {
  return result.status === 'CANCELED' && result.balanceAmount === 0;
}

/** 승인 중단·만료 또는 전액 취소가 확정된 주문만 새 주문으로 교체할 수 있다. */
export function isUnpaid(result: TossResponse) {
  return ['ABORTED', 'EXPIRED'].includes(result.status) || isFullyCanceled(result);
}

/** 승인 정보가 일치하면 보관, 미결제가 확인되면 실패로 분류한다. 응답이 없거나 금액·키·잔액이 다르면 판단을 보류한다. */
export function resolveStatus(input: PaymentRequest, result: TossResponse | null): PaymentStatus {
  if (!result || !matchesOrder(input, result) || input.paymentKey !== result.paymentKey) {
    return 'UNKNOWN';
  }
  // 토스의 DONE은 결제 승인 완료다. WorkBridge에서는 검수 전까지 돈을 보관한다는 뜻으로 HELD를 기록한다.
  if (isFullyPaid(result, input.amount)) return 'HELD';
  if (isUnpaid(result)) return 'FAILED';
  return 'UNKNOWN';
}
