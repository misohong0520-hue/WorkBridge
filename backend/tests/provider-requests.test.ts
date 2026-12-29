/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 토스 결제 승인과 조회 요청을 가로채 인증 정보, 결제 금액과 잔액 대조, 실패 시 복구를 확인한다.
 */

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { confirmToss, lookupToss } from '../src/integrations/toss/toss.client.js';
import { resolveTossApproval } from '../src/modules/payments/toss-approval.js';

// vi.hoisted 안의 코드는 위에 적힌 import보다 먼저 실행된다.
// 외부 서비스 모듈이 처음 로드될 때부터 실제 통신 대신 이 함수가 요청을 받는다.
const fetchStub = vi.hoisted(() => {
  const stub = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', stub);
  return stub;
});
// 결제 모듈에는 테스트용 키 쌍만 제공한다. 실제 서버의 설정 파일은 읽지 않는다.
vi.mock('../src/config/env.js', () => ({
  env: {
    NODE_ENV: 'production',
    ALLOW_MOCK_PAYMENTS: false,
    TOSS_CLIENT_KEY: 'test_ck_dummy',
    TOSS_SECRET_KEY: 'test_sk_dummy',
  },
}));

// 미리 지정하지 않은 통신은 실패시켜 예상치 못한 추가 요청을 찾아낸다.
beforeEach(() => {
  fetchStub.mockReset().mockRejectedValue(new Error('예상하지 않은 네트워크 요청입니다.'));
});
// 다른 검사에서 정상적인 네트워크 함수를 사용하도록 복구한다.
afterAll(() => {
  vi.unstubAllGlobals();
});

/** 예상한 통신이 한 건뿐인지 확인하고 해당 요청을 반환해 헤더와 본문을 검사한다. */
function onlyRequest() {
  expect(fetchStub).toHaveBeenCalledTimes(1);
  return new Request(...fetchStub.mock.calls[0]);
}

describe('토스페이먼츠 API 개별 연동', () => {
  const input = { orderId: 'wb_order-01', paymentKey: 'payment_dummy', amount: 320_000 };
  const result = {
    orderId: input.orderId,
    paymentKey: input.paymentKey,
    totalAmount: input.amount,
    balanceAmount: input.amount,
    currency: 'KRW',
    status: 'DONE',
  };
  const authorization = 'Basic ' + Buffer.from('test_sk_dummy:').toString('base64');

  it('승인 요청에 테스트 시크릿 키와 주문별 멱등키를 사용한다', async () => {
    fetchStub.mockResolvedValueOnce(Response.json(result));
    await expect(confirmToss(input)).resolves.toEqual(result);
    const request = onlyRequest();
    expect(request.url).toBe('https://api.tosspayments.com/v1/payments/confirm');
    expect(request.method).toBe('POST');
    expect(request.headers.get('authorization')).toBe(authorization);
    expect(request.headers.get('idempotency-key')).toBe(input.orderId);
    expect(request.headers.get('content-type')).toBe('application/json');
    expect(await request.json()).toEqual(input);
  });

  it('결제 복구는 주문번호로 한 번 조회하며 승인 요청을 반복하지 않는다', async () => {
    fetchStub.mockResolvedValueOnce(Response.json(result));
    await expect(lookupToss(input.orderId)).resolves.toEqual(result);
    const request = onlyRequest();
    expect(request.url).toBe('https://api.tosspayments.com/v1/payments/orders/wb_order-01');
    expect(request.method).toBe('GET');
    expect(request.headers.get('authorization')).toBe(authorization);
    expect(request.headers.has('idempotency-key')).toBe(false);
    expect(request.body).toBeNull();
  });

  it('주문 조회에서 결제 내역이 없는 경우만 null을 반환한다', async () => {
    fetchStub.mockResolvedValueOnce(Response.json({ code: 'NOT_FOUND_PAYMENT' }, { status: 404 }));
    await expect(lookupToss(input.orderId)).resolves.toBeNull();
    fetchStub.mockResolvedValueOnce(Response.json({ code: 'INVALID_API_KEY' }, { status: 401 }));
    await expect(lookupToss(input.orderId)).rejects.toMatchObject({ status: 502 });
    expect(fetchStub).toHaveBeenCalledTimes(2);
  });

  it('승인 응답이 끊기면 같은 주문을 조회해 결제 성공을 복구한다', async () => {
    fetchStub.mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce(Response.json(result));
    await expect(resolveTossApproval(input, 'confirm')).resolves.toBe('HELD');
    expect(fetchStub.mock.calls.map(([, init]) => init?.method)).toEqual(['POST', 'GET']);
  });

  it('승인과 재조회 모두 잔액이 누락된 응답만으로는 결제를 확정하지 않는다', async () => {
    const incomplete = { ...result, balanceAmount: undefined };
    fetchStub.mockResolvedValueOnce(Response.json(incomplete));
    await expect(resolveTossApproval(input, 'confirm')).resolves.toBe('UNKNOWN');
    fetchStub.mockResolvedValueOnce(Response.json(incomplete));
    await expect(resolveTossApproval(input, 'lookup')).resolves.toBe('UNKNOWN');
    expect(fetchStub.mock.calls.map(([, init]) => init?.method)).toEqual(['POST', 'GET']);
  });

  it('결제사가 명시적으로 거절하고 내역이 없을 때만 재결제를 허용한다', async () => {
    /** 주문 조회 결과가 없을 때의 토스 응답을 만들어 결제 거절과 구분한다. */
    const noPayment = () => Response.json({ code: 'NOT_FOUND_PAYMENT' }, { status: 404 });
    /** 카드 승인이 명시적으로 거절된 상황을 만들어 일시적인 조회 실패와 구분한다. */
    const rejected = () => Response.json({ code: 'INVALID_REJECT_CARD' }, { status: 400 });
    fetchStub.mockResolvedValueOnce(rejected()).mockResolvedValueOnce(noPayment());
    await expect(resolveTossApproval(input, 'confirm')).resolves.toBe('FAILED');

    fetchStub.mockResolvedValueOnce(rejected()).mockRejectedValueOnce(new Error('timeout'));
    await expect(resolveTossApproval(input, 'confirm')).resolves.toBe('UNKNOWN');

    fetchStub.mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce(noPayment());
    await expect(resolveTossApproval(input, 'confirm')).resolves.toBe('UNKNOWN');
  });

  it('재조회 시 결제 내역이 없어도 재승인하지 않고 결과를 보류한다', async () => {
    fetchStub.mockResolvedValueOnce(Response.json({ code: 'NOT_FOUND_PAYMENT' }, { status: 404 }));
    await expect(resolveTossApproval(input, 'lookup')).resolves.toBe('UNKNOWN');
    expect(onlyRequest().method).toBe('GET');
  });

  it('승인과 조회 응답에서 통화가 누락되면 금액을 신뢰하지 않는다', async () => {
    const missingCurrency = { ...result, currency: undefined };
    fetchStub.mockResolvedValueOnce(Response.json(missingCurrency));
    await expect(confirmToss(input)).rejects.toThrow();
    fetchStub.mockResolvedValueOnce(Response.json(missingCurrency));
    await expect(lookupToss(input.orderId)).rejects.toThrow();
  });
});
