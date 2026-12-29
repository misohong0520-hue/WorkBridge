/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 한국 시간 기준 기본 조회 기간, 유효한 날짜 범위와 통계에 포함할 데이터 분류를 검증한다.
 */

import { describe, expect, it } from 'vitest';

import { metricsQuery, resolveRange } from '../src/modules/metrics/metrics.schema.js';

describe('운영 통계 필터', () => {
  it('한국 시간으로 월이 바뀌면 새 달의 시드 제외 통계를 기본값으로 삼는다', () => {
    // UTC로 12월 31일 오후 3시는 한국의 새해 첫날 자정이다. 바로 1밀리초 전과 조회 월이 달라야 한다.
    const midnight = new Date('2026-12-31T15:00:00Z');
    expect(resolveRange({}, midnight)).toMatchObject({
      from: '2027-01-01',
      to: '2027-01-01',
      scope: 'TEST',
    });
    expect(resolveRange({}, new Date(midnight.getTime() - 1))).toMatchObject({
      from: '2026-12-01',
      to: '2026-12-31',
    });
  });
  it('시작일과 종료일을 모두 검증하고 알려진 데이터 구분과 계약 상태만 허용한다', () => {
    for (const query of [
      { from: '2027-01-01' },
      { from: '2027-01-02', to: '2027-01-01' },
      { from: '2027-02-29', to: '2027-03-01' },
      { status: 'INVALID' },
      { scope: 'PRIVATE' },
      { userId: 'someone' },
    ]) {
      expect(metricsQuery.safeParse(query).success).toBe(false);
    }
    const filters = { from: '2027-01-01', to: '2027-01-01', status: 'REFUNDED', scope: 'SEED' };
    expect(resolveRange(metricsQuery.parse(filters))).toEqual(filters);
  });
});
