/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 실제 결제망에 연결하지 않고 주문별 상태를 메모리에 보관해 웹훅과 별개로 조회 결과를 제공한다.
 */

import { randomUUID } from 'node:crypto';

import { z } from 'zod';

const payments = 'https://api.tosspayments.com/v1/payments';
const authorization = 'Basic ' + Buffer.from('test_sk_trade_local:').toString('base64');
const confirmation = z.strictObject({
  orderId: z.string(),
  paymentKey: z.string(),
  amount: z.int().positive(),
});
const cancellation = z.strictObject({ cancelReason: z.string().trim().min(1) });

type Call = { orderId: string; action: 'confirm' | 'lookup' | 'cancel' };
type Order = {
  orderId: string;
  paymentKey: string;
  totalAmount: number;
  status: 'READY' | 'DONE' | 'CANCELED';
  lastTransactionKey?: string;
  refund?: { id: string; reason: string };
};

/** 가상 주문의 현재 상태를 결제사 응답 필드로 바꿔 조회와 승인, 취소가 같은 값을 반환하게 한다. */
function result(order: Order) {
  return Response.json({
    orderId: order.orderId,
    paymentKey: order.paymentKey,
    totalAmount: order.totalAmount,
    currency: 'KRW',
    status: order.status,
    balanceAmount: order.status === 'CANCELED' ? 0 : order.totalAmount,
    lastTransactionKey: order.lastTransactionKey,
  });
}

/** 호출할 때마다 독립된 주문 목록과 요청 기록, 통신 대체 함수를 만들어 검사끼리 섞이지 않게 한다. */
export function createTradeGateway() {
  const orders = new Map<string, Order>();
  const calls: Call[] = [];
  const unexpected: string[] = [];

  /** 주문 번호와 금액을 등록하고 해당 주문을 승인할 때 쓸 결제 키를 발급한다. */
  function register(orderId: string, amount: number) {
    if (!/^[A-Za-z0-9_-]+$/.test(orderId) || !Number.isSafeInteger(amount) || amount < 1)
      throw Error('가상 주문번호와 금액을 확인해 주세요.');
    if (orders.has(orderId)) throw Error('이미 등록한 가상 주문입니다.');
    const paymentKey = 'local_' + randomUUID();
    orders.set(orderId, { orderId, paymentKey, totalAmount: amount, status: 'READY' });
    return paymentKey;
  }

  /** 저장된 주문과 승인 입력, 중복 방지 키를 대조하고 준비 상태인 주문만 승인 상태로 바꾼다. */
  async function confirm(request: Request) {
    const { orderId, paymentKey, amount } = confirmation.parse(await request.json());
    const order = orders.get(orderId);
    if (!order || order.paymentKey !== paymentKey || order.totalAmount !== amount)
      throw Error('등록한 주문과 승인 요청이 다릅니다.');
    if (request.headers.get('Idempotency-Key') !== orderId) throw Error('승인 멱등키가 다릅니다.');
    calls.push({ orderId, action: 'confirm' });
    if (order.status === 'READY') {
      order.status = 'DONE';
      order.lastTransactionKey = randomUUID();
    }
    return result(order);
  }

  /** 전액 취소를 기록한다. 이미 처리한 경우에는 요청 ID와 사유가 같을 때만 이전 결과를 돌려준다. */
  async function cancel(request: Request, paymentKey: string) {
    const { cancelReason } = cancellation.parse(await request.json());
    const id = request.headers.get('Idempotency-Key');
    // 취소 요청은 주문 번호 대신 결제 키를 사용하므로 해당 키에 연결된 거래를 먼저 찾는다.
    const order = [...orders.values()].find((entry) => entry.paymentKey === paymentKey);
    if (!order || order.status === 'READY' || !id) throw Error('전액 취소 대상이나 멱등키가 없습니다.');
    calls.push({ orderId: order.orderId, action: 'cancel' });
    if (order.refund) {
      if (order.refund.id !== id || order.refund.reason !== cancelReason)
        throw Error('중복 취소 요청의 멱등키나 사유가 다릅니다.');
      return result(order);
    }
    order.refund = { id, reason: cancelReason };
    order.status = 'CANCELED';
    order.lastTransactionKey = randomUUID();
    return result(order);
  }

  /**
   * 요청 주소, 인증과 메서드를 검사하고 허용된 승인, 취소와 조회만 메모리에서 처리한다.
   * 웹훅 본문과 별개로 보관한 주문 상태를 사용하며 실제 네트워크로 요청을 넘기지 않는다.
   */
  const fakeFetch: typeof fetch = async (input, init) => {
    try {
      const request = new Request(input, init);
      if (
        !request.url.startsWith(payments + '/') ||
        request.headers.get('Authorization') !== authorization
      )
        throw Error('허용되지 않은 요청입니다.');
      // 주문 조회는 URL에 있는 주문 번호로 찾는다. 승인과 취소는 아래에서 별도로 요청 방식과 본문을 확인한다.
      const path = request.url.slice(payments.length);
      const lookup = /^\/orders\/([\w-]+)$/.exec(path);
      if (request.method === 'GET' && lookup) {
        const order = orders.get(lookup[1]);
        if (!order) throw Error('등록하지 않은 가상 주문입니다.');
        calls.push({ orderId: order.orderId, action: 'lookup' });
        return result(order);
      }
      if (request.method !== 'POST' || request.headers.get('Content-Type') !== 'application/json')
        throw Error('PG 요청 형식이 다릅니다.');
      if (path === '/confirm') return await confirm(request);
      const refund = /^\/([\w-]+)\/cancel$/.exec(path);
      if (refund) return await cancel(request, refund[1]);
      throw Error('지원하지 않는 PG 경로입니다.');
    } catch {
      // 앱이 PG 오류를 흡수해도 테스트에서 확인한다. 키나 요청 원문은 기록하지 않는다.
      const reason = '예상하지 않은 외부 호출 또는 잘못된 가상 PG 요청입니다.';
      unexpected.push(reason);
      throw Error(reason);
    }
  };

  return { fetch: fakeFetch, register, calls, unexpected };
}
