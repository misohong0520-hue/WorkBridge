/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 도전 10의 기본 조회 기간과 직전 기간이 한국 자정, 연말, 윤일에도 같은 기준을 쓰는지 확인한다.
 */

import { describe, expect, it } from 'vitest';

import {
  metricsQuery,
  previousRange,
  resolveRange,
} from '../src/modules/admin-metrics/metrics.schema.js';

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
  // 시작일과 종료일을 모두 세며 한 달 전의 같은 날짜와 비교하지 않는다.
  it.each([
    ['2027-01-01', '2027-01-01', '2026-12-31', '2026-12-31'],
    ['2024-03-01', '2024-03-02', '2024-02-28', '2024-02-29'],
    ['2025-03-01', '2025-03-31', '2025-01-29', '2025-02-28'],
    ['0001-01-02', '0001-01-02', '0001-01-01', '0001-01-01'],
  ])('%s부터 %s까지의 직전 기간과 자료·상태 조건을 확인한다', (from, to, start, end) => {
    const conditions = { scope: 'SEED', status: 'REFUNDED' } as const;
    expect(previousRange({ from, to, ...conditions })).toEqual({ ...conditions, from: start, to: end });
  });
  it('날짜를 지정하지 않은 비교 요청은 한국 시각의 오늘까지를 기준으로 한다', () => {
    const query = metricsQuery.parse({ compare: 'previous' });
    const current = resolveRange(query, new Date('2025-02-28T15:00:00Z'));
    expect(previousRange(current)).toMatchObject({
      from: '2025-02-28',
      to: '2025-02-28',
      scope: 'TEST',
    });
  });
  it('시작일과 종료일을 모두 검증하고 알려진 데이터 구분과 계약 상태만 허용한다', () => {
    for (const query of [
      { from: '2027-01-01' },
      { from: '2027-01-02', to: '2027-01-01' },
      { from: '2027-02-29', to: '2027-03-01' },
      { status: 'INVALID' },
      { compare: 'lastMonth' },
      { compare: ['previous', 'previous'] },
      { from: '0000-01-01', to: '0001-01-01' },
      { scope: 'PRIVATE' },
      { userId: 'someone' },
    ]) {
      expect(metricsQuery.safeParse(query).success).toBe(false);
    }
    const filters = { from: '2027-01-01', to: '2027-01-01', status: 'REFUNDED', scope: 'SEED' };
    expect(resolveRange(metricsQuery.parse(filters))).toEqual(filters);
  });
});
