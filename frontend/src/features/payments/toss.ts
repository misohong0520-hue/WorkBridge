/*
 * features/payments 폴더는 계약별 결제 요청과 승인 확인, 환불과 정산 내역 조회를 담당한다.
 * 이 파일은 계약 거래와 개인 거래가 공유하는 토스 테스트 카드 창과 취소 안내를 제공한다.
 */

/** 입력값이 토스 테스트용 클라이언트 키 형식의 문자열인지 검사한다. */
export function isTossTestKey(key: unknown): key is string {
  return typeof key === 'string' && /^test_ck_[a-zA-Z0-9_-]+$/.test(key);
}

/** 토스가 돌려준 오류 코드 중 사용자 취소를 의미하는 두 경우를 구별한다. */
export function isPaymentCanceled(code: unknown) {
  return code === 'USER_CANCEL' || code === 'PAY_PROCESS_CANCELED';
}

type CardOrder = { orderId: string; amount: number };
type Checkout = { orderName: string; successPath: string; failPath: string };

/**
 * 카드 창을 열 때만 토스 라이브러리를 불러와 원화 금액과 주문 번호를 넘긴다.
 * 카드 인증에 성공하면 성공 주소에서 서버 승인을 요청하고, 실패하면 별도 주소에서 결과를 안내한다.
 * 사용자가 창을 닫은 경우와 결제창을 열지 못한 경우를 구분해 안내한다.
 */
export async function openTossCard(key: string, order: CardOrder, checkout: Checkout) {
  try {
    const { loadTossPayments, ANONYMOUS } = await import('@tosspayments/tosspayments-sdk');
    const toss = await loadTossPayments(key);
    // ANONYMOUS는 토스에 회원별 고객 키를 등록하지 않는다는 뜻이다. WorkBridge는 자체 주문 번호로 거래를 구분한다.
    const payment = toss.payment({ customerKey: ANONYMOUS });
    await payment.requestPayment({
      method: 'CARD',
      amount: { currency: 'KRW', value: order.amount },
      orderId: order.orderId,
      orderName: checkout.orderName.slice(0, 90),
      // 결제창에서 돌아오는 주소는 결제를 시작한 사이트를 기준으로 만든다. 성공 경로에 도착한 뒤 서버 승인 절차가 남는다.
      successUrl: location.origin + checkout.successPath,
      failUrl: location.origin + checkout.failPath,
    });
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
    if (isPaymentCanceled(code)) throw new Error('결제를 취소했습니다. 준비되면 다시 시도해 주세요.');
    throw new Error('토스 결제창을 열 수 없습니다. 잠시 후 다시 시도해 주세요.');
  }
}
