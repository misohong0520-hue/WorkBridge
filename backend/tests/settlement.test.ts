/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 과거 전액 정산 기록과 수수료가 적용된 정산을 구분해 원 단위 차감액과 순지급액을 검증한다.
 */

import { expect, it } from 'vitest';

import { settlementAmounts, settlementNetAmount } from '../src/modules/contracts/settlement.js';

it('순지급액이 비어 있는 과거 정산에만 총액을 적용한다', () => {
  // null은 과거에 순지급액을 따로 기록하지 않았다는 뜻이다. 실제로 0원을 기록한 경우까지 총액으로 바꾸면 안 된다.
  expect(settlementNetAmount({ amount: 1000, netAmount: null })).toBe(1000);
  expect(settlementNetAmount({ amount: 1000, netAmount: 900 })).toBe(900);
  expect(settlementNetAmount({ amount: 1000, netAmount: 0 })).toBe(0);
});

it.each([
  [1000, 10, 100, 900],
  // 1,009원의 10%에서 1원 미만을 버려 수수료는 100원, 나머지는 909원이다.
  [1009, 10, 100, 909],
  [5200000, 10, 520000, 4680000],
  [5200000, 0, 0, 5200000],
  [1_000_000_000, 10, 100_000_000, 900_000_000],
])('총액 %i원, 수수료율 %i%% 정산', (amount, feeRate, feeAmount, netAmount) => {
  expect(settlementAmounts(amount, feeRate)).toEqual({ amount, feeRate, feeAmount, netAmount });
});
it.each([
  [0, 10],
  [1.5, 10],
  [10, 11],
  [1_000_000_001, 10],
])('허용하지 않은 금액과 적용률을 차단한다', (amount, rate) => {
  expect(() => settlementAmounts(amount, rate)).toThrow(RangeError);
});
