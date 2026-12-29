/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 작업을 제외하는 표현과 수량·단위 해석을 검사하고 기능 목록과 수량별 작업의 불일치를 차단하는지 확인한다.
 */

import { expect, it } from 'vitest';

import { scopeSchema, suggestWork } from '../src/integrations/ai/estimate.scope.js';
it('제외·수량·단위를 구분하고 기능 목록과 다른 지시를 거부한다', () => {
  const work = suggestWork({ description: '로그인 필요, 결제는 제외, 예약 50개 지점', skills: [] });
  expect(work).toEqual([
    { name: '로그인', quantity: 1, unit: '건' },
    { name: '예약', quantity: 50, unit: '지점' },
  ]);
  // 작업 상세에는 로그인이 있지만 요약 목록에는 빠져 있다. 두 목록 중 하나를 임의로 선택해 견적을 내면 안 된다.
  expect(scopeSchema.safeParse({ work, features: ['예약'], skills: [] }).success).toBe(false);
  expect(suggestWork({ description: '예약 2개 지점', skills: [] })[0].quantity).toBe(2);
});
