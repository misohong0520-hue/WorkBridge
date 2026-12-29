/*
 * integrations/toss는 토스페이먼츠와 주고받는 요청 형식과 응답 해석을 담당한다.
 * 서버에서만 결제 승인, 취소, 주문 조회를 요청한다. 결제 상태를 확정하는 판단은 호출한 서비스가 맡는다.
 */

import { env } from '../../config/env.js';
import { resolvePaymentProvider } from '../../config/features.js';
import { AppError } from '../../middleware/error.middleware.js';
import { type PaymentRequest, type TossResponse, tossResponse } from './toss.types.js';

export class TossApprovalRejected extends Error {}

/**
 * HTTP 상태와 오류 코드가 명시적인 카드 거절이나 결제 세션 소멸을 가리키는지 판별한다.
 * 중복 처리, 인증 오류와 시간 초과는 실제 승인 결과를 알 수 없으므로 거절로 분류하지 않는다.
 */
function isDeclined(status: number, code: unknown) {
  if (status === 400) return code === 'INVALID_REJECT_CARD';
  if (status === 404) return code === 'NOT_FOUND_PAYMENT_SESSION';
  return status === 403 && (code === 'REJECT_CARD_PAYMENT' || code === 'REJECT_CARD_COMPANY');
}

/** 환경 설정에서 결제 방식을 결정한다. 사용할 수 없으면 주문 처리 전에 서비스 오류를 반환한다. */
export function getProvider() {
  const provider = resolvePaymentProvider(env);
  if (!provider)
    throw new AppError(503, '지금은 결제를 진행할 수 없습니다. 잠시 후 다시 시도해 주세요.');
  return provider;
}

/** 승인과 취소에 중복 방지 키를 붙이고 응답을 검사한다. 주문 조회에서 결제가 없을 때만 null을 돌려준다. */
async function requestToss(
  path: string,
  input?: PaymentRequest | { cancelReason: string },
  requestId?: string,
): Promise<TossResponse | null> {
  if (getProvider() !== 'TOSS') throw new AppError(503, '토스 결제를 사용할 수 없습니다.');
  const headers = new Headers({
    Authorization: 'Basic ' + Buffer.from(env.TOSS_SECRET_KEY + ':').toString('base64'),
    'Content-Type': 'application/json',
  });
  // 승인 재시도는 같은 주문 번호를, 취소 재시도는 같은 취소 요청 ID를 써야 중복 처리를 막을 수 있다.
  if (input) headers.set('Idempotency-Key', 'orderId' in input ? input.orderId : requestId!);
  const response = await fetch('https://api.tosspayments.com/v1/payments' + path, {
    method: input ? 'POST' : 'GET',
    redirect: 'error',
    headers,
    body: input ? JSON.stringify(input) : undefined,
    signal: AbortSignal.timeout(10_000),
  });
  const body = await response.json();
  // 취소 요청에 대한 명확한 거절만 따로 분류한다. 응답이 불분명할 때 취소가 끝났다고 기록하면 실제 잔액과 어긋날 수 있다.
  const invalidCancel =
    input &&
    'cancelReason' in input &&
    response.status === 400 &&
    [
      'NOT_CANCELABLE_AMOUNT',
      'INVALID_REQUEST',
      'INVALID_STOPPED_CARD',
      'NOT_ALLOWED_PARTIAL_REFUND',
    ].includes(body?.code);
  if (invalidCancel || (input && isDeclined(response.status, body?.code)))
    throw new TossApprovalRejected();
  // 주문 조회에서 토스가 결제 내역이 없다고 확인해 준 경우만 null이다. 통신 실패나 해석할 수 없는 응답은 오류로 구분한다.
  if (!input && response.status === 404 && body?.code === 'NOT_FOUND_PAYMENT') return null;
  if (!response.ok) throw new AppError(502, '토스 결제 결과를 확인할 수 없습니다.');
  return tossResponse.parse(body);
}

/** 서버에서 확인할 주문 번호와 결제 키, 금액을 토스 승인 경로에 전달한다. */
export function confirmToss(input: PaymentRequest) {
  return requestToss('/confirm', input);
}

/** 결제 키에 해당하는 취소 요청에 사유와 재시도에도 유지할 요청 ID를 전달한다. */
export function cancelToss(paymentKey: string, reason: string, requestId: string) {
  return requestToss(
    '/' + encodeURIComponent(paymentKey) + '/cancel',
    { cancelReason: reason },
    requestId,
  );
}

/** 주문 번호로 토스의 현재 결제 상태를 읽어 승인 결과가 불확실한 거래의 대조에 사용한다. */
export function lookupToss(orderId: string) {
  return requestToss('/orders/' + encodeURIComponent(orderId));
}
