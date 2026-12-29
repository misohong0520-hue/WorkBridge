/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 작업을 제외하는 표현과 수량·단위 해석을 검사하고 기능 목록과 수량별 작업의 불일치를 차단하는지 확인한다.
 */

import { expect, it } from 'vitest';

import { inspectWork, scopeSchema, suggestWork } from '../src/integrations/ai/estimate.scope.js';
import { resolveWork } from '../src/modules/estimates/estimate.rules.js';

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

it.each(['50개 지점에 예약 기능이 필요합니다', '예약 50개 지점', '５０개 지점의 예약'])(
  '앞뒤의 작업량과 단위를 읽는다 · %s',
  (description) => {
    expect(suggestWork({ description, skills: [] })).toEqual([
      { name: '예약', quantity: 50, unit: '지점' },
    ]);
  },
);
it('제목도 검사하고 연결된 기능의 제외 범위를 구분한다', () => {
  expect(
    suggestWork({
      title: '회원가입 제외',
      description: '로그인과 결제 기능은 제외합니다. 예약 1,000개 지점',
      skills: [],
    }),
  ).toEqual([{ name: '예약', quantity: 1000, unit: '지점' }]);
  expect(suggestWork({ description: '로그인 필요, 결제 기능은 제외합니다.', skills: [] })).toEqual([
    { name: '로그인', quantity: 1, unit: '건' },
  ]);
});
it('한 줄에 나열한 기능과 다음 줄의 작업에 이전 수량을 중복으로 붙이지 않는다', () => {
  const draft = { description: '예약: 50개 지점 결제 2건\n로그인 필요', skills: [] };
  expect(inspectWork(draft)).toMatchObject({
    work: [
      { name: '로그인', quantity: 1, unit: '건' },
      { name: '예약', quantity: 50, unit: '지점' },
      { name: '결제', quantity: 2, unit: '건' },
    ],
    defaulted: ['로그인'],
    quantityRequired: [],
  });
});
it('기능마다 붙은 조사와 제외를 취소하는 표현을 구분한다', () => {
  const description =
    '로그인 기능과 결제 기능은 제외합니다. 검색은 필요가 없습니다. 예약과 취소는 제외하지 마세요.';
  expect(suggestWork({ description, skills: [] }).map((work) => work.name)).toEqual(['예약', '취소']);
});
it.each([
  '예약 1001개 지점',
  '예약 0건',
  '예약 2지점, 예약 5지점',
  '예약 1.5일',
  '예약 1개월',
  '예약 7-10일',
  '3~5개 지점에 예약',
  '2개 지점에 예약 5건',
  '1,001개 지점에 예약',
])('잘못된 수량은 확인 전까지 분석하지 않는다 · %s', (description) => {
  const draft = { description, skills: [] };
  expect(inspectWork(draft).quantityRequired).toEqual(['예약']);
  expect(() => resolveWork(draft)).toThrow();
  expect(resolveWork(draft, [{ name: '예약', quantity: 3, unit: '지점' }])[0].quantity).toBe(3);
});
it('제외 항목을 먼저 빼고 16개를 고른다', () => {
  const draft = {
    description:
      '로그인 회원가입 프로필 예약 취소 검색 필터 목록 상세보기 상품등록 장바구니 주문 결제 환불 배송 정산 제외 촬영',
    skills: [],
  };
  expect(inspectWork(draft).work.at(-1)?.name).toBe('촬영');
  expect(inspectWork({ ...draft, description: draft.description + ' 번역' }).truncated).toBe(true);
});
