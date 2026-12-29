/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 거래 단계별 입력 검증과 권한 판정, 승인 잔액 대조를 독립적으로 검사한다. 견적 합계와 서명 버전도 확인한다.
 */

import { describe, expect, it, vi } from 'vitest';

import { extractScope } from '../src/integrations/ai/estimate.scope.js';
import { reviewSchema } from '../src/modules/contract-reviews/review.schema.js';
import { deliverySchema, signSchema } from '../src/modules/contracts/contract.schema.js';
import { ensureVersion, getCounterparty } from '../src/modules/contracts/contract.transaction.js';
import { calculateEstimate } from '../src/modules/estimates/estimate.rules.js';
import {
  isExpired,
  resolveStatus,
  validateOrder,
  validatePayment,
} from '../src/modules/payments/payment.rules.js';

// 계산과 권한 판정만 검사하므로 모듈을 읽을 때 필요한 DB와 환경 설정을 작은 대체 객체로 제공한다.
vi.mock('../src/lib/prisma.js', () => ({ prisma: {} }));
vi.mock('../src/config/env.js', () => ({ env: { NODE_ENV: 'test' } }));

describe('견적과 권한', () => {
  const login = {
    name: '로그인',
    unit: '건' as const,
    description: '회원 로그인',
    unitPrice: 300_000,
    quantity: 1,
    reason: '세션 처리',
  };
  it('외부 응답의 합계를 신뢰하지 않고 항목별 금액으로 다시 계산한다', () => {
    const items = [login, { ...login, name: '목록', quantity: 2, unitPrice: 200_000 }];
    expect(calculateEstimate({ items, total: 1 }, items).total).toBe(700_000);
  });
  it('음수와 허용 범위를 초과한 합계를 거부한다', () => {
    expect(() => calculateEstimate({ items: [{ ...login, quantity: -1 }] }, [login])).toThrow();
    expect(() =>
      calculateEstimate({ items: [{ ...login, unitPrice: 1_000_000_000, quantity: 2 }] }, [
        { ...login, quantity: 2 },
      ]),
    ).toThrow();
  });
  it('초안에서 연락처와 링크 대신 허용된 기능과 기술만 추린다', () => {
    const scope = extractScope({
      description: '검색 010-2222-3333 login@example.com https://example.com/chat',
      skills: ['React'],
    });
    expect(scope).toEqual({ features: ['검색'], skills: ['React'] });
  });
  it('상대방은 서버가 결정하고 제3자는 거부한다', () => {
    const parties = { clientId: 'client', freelancerId: 'freelancer' };
    expect(getCounterparty(parties, 'client')).toBe('freelancer');
    expect(getCounterparty(parties, 'freelancer')).toBe('client');
    expect(() => getCounterparty(parties, 'unknown')).toThrow();
  });
  it('이전 버전 서명 및 동의 누락을 차단한다', () => {
    expect(() => ensureVersion({ version: 2 }, 1)).toThrow();
    expect(signSchema.safeParse({ name: '홍길동', version: 2, consent: false }).success).toBe(false);
  });
  it('유효한 납품 링크 및 리뷰 점수만 허용하고 사용자 조작을 차단한다', () => {
    expect(deliverySchema.safeParse({ message: '작업 결과', url: 'javascript:void(0)' }).success).toBe(
      false,
    );
    expect(reviewSchema.safeParse({ rating: 6, comment: '좋아요' }).success).toBe(false);
    expect(reviewSchema.safeParse({ rating: 5, comment: '좋아요', targetId: 'other' }).success).toBe(
      false,
    );
  });
});

describe('테스트 결제', () => {
  const input = { amount: 1000, orderId: 'order01', paymentKey: 'key' };
  const order = { ...input, paymentKey: null, provider: 'TOSS' as const };
  const contract = { clientId: 'client', amount: 1000, status: 'SIGNED' as const };
  const approved = {
    orderId: input.orderId,
    paymentKey: input.paymentKey,
    totalAmount: 1000,
    balanceAmount: 1000,
    currency: 'KRW',
    status: 'DONE',
  };
  it('서명 전 주문과 다른 사용자의 주문을 거부한다', () => {
    expect(() => validateOrder({ ...contract, status: 'SIGNING' }, 'client')).toThrow();
    expect(() => validateOrder(contract, 'freelancer')).toThrow();
    expect(validateOrder(contract, 'client')).toBe(1000);
  });
  it('요청·DB·서명한 계약 중 하나라도 금액이 다르면 승인하지 않는다', () => {
    expect(() => validatePayment({ ...input, amount: 500 }, order, 1000)).toThrow();
    expect(() => validatePayment(input, order, 1100)).toThrow();
    expect(() => validatePayment(input, { ...order, amount: 500 }, 1000)).toThrow();
  });
  it('처리 중인 주문을 만료로 변경하지 않는다', () => {
    expect(isExpired({ createdAt: new Date(0), status: 'READY' }, 1_800_000)).toBe(true);
    expect(isExpired({ createdAt: new Date(0), status: 'CONFIRMING' }, 1_800_000)).toBe(false);
  });
  it('정확히 일치하는 DONE만 대금을 보관한다', () => {
    expect(resolveStatus(input, approved)).toBe('HELD');
    expect(resolveStatus(input, { ...approved, balanceAmount: undefined })).toBe('UNKNOWN');
    expect(resolveStatus(input, { ...approved, balanceAmount: 999 })).toBe('UNKNOWN');
    expect(resolveStatus(input, { ...approved, status: 'ABORTED' })).toBe('FAILED');
    expect(resolveStatus(input, { ...approved, orderId: 'other' })).toBe('UNKNOWN');
    expect(resolveStatus(input, { ...approved, paymentKey: 'other' })).toBe('UNKNOWN');
    expect(resolveStatus(input, { ...approved, totalAmount: 1100 })).toBe('UNKNOWN');
    expect(resolveStatus(input, { ...approved, currency: 'USD' })).toBe('UNKNOWN');
    expect(resolveStatus(input, { ...approved, currency: 'USD', status: 'EXPIRED' })).toBe('UNKNOWN');
    expect(resolveStatus(input, null)).toBe('UNKNOWN');
  });
});
