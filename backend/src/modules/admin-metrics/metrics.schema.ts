/*
 * modules/admin-metrics 폴더는 관리자 대시보드에 표시할 기간별 회원·공고·계약·결제 통계를 제공한다.
 * 이 파일은 조회 조건을 검사하고 한국 날짜에 맞는 기본 기간과 비교 기간, 응답의 집계 형식을 정한다.
 */

import { z } from 'zod';

import { ContractStatus } from '../../generated/prisma/enums.js';
import { AppError } from '../../middleware/error.middleware.js';

// ISO 날짜 형태를 확인한 다음 DB에서 처리할 수 없는 0년을 제외한다.
const firstDate = '0001-01-01';
const date = z.iso.date().refine((value) => value >= firstDate, '날짜를 확인해 주세요.');
const filters = z.strictObject({
  from: date,
  to: date,
  scope: z.enum(['ALL', 'TEST', 'SEED']),
  status: z.enum(ContractStatus).optional(),
});
// 시작일과 종료일은 함께 입력하거나 둘 다 생략한다. 같은 날을 지정하면 하루만 집계한다.
export const metricsQuery = filters
  .partial()
  .extend({ compare: z.literal('previous').optional() })
  .refine(
    ({ from, to }) => Boolean(from) === Boolean(to) && (!from || !to || from <= to),
    '시작일과 종료일을 올바르게 입력해 주세요.',
  );

/** 기간이 없으면 한국 시각 기준 이달 1일부터 오늘까지를 사용한다. 거래 구분을 생략하면 TEST를 선택한다. */
export function resolveRange(query: z.infer<typeof metricsQuery>, now = new Date()) {
  // sv-SE는 날짜를 연-월-일 순으로 표기한다. 시간대는 서울로 지정해 서버가 UTC를 쓰더라도 한국의 날짜로 계산한다.
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(now);
  return {
    from: query.from ?? today.slice(0, 8) + '01',
    to: query.to ?? today,
    scope: query.scope ?? 'TEST',
    status: query.status,
  };
}

export type MetricsFilters = z.infer<typeof filters>;
export type Comparison = z.infer<typeof metricsQuery>['compare'];

const dayMs = 24 * 60 * 60 * 1000;

/** 조회 시작일 바로 전날까지 같은 일수를 거슬러 올라간다. 비교 시작일이 서기 1년보다 앞서면 요청을 거부한다. */
export function previousRange(current: MetricsFilters): MetricsFilters {
  // 날짜 문자열끼리만 계산해 서버 시간대에 따른 오차를 피한다. 실제 한국 자정 변환은 DB에서 두 기간에 같이 적용한다.
  const start = Date.parse(current.from);
  const duration = Date.parse(current.to) - start + dayMs;
  if (start - duration < Date.parse(firstDate)) {
    throw new AppError(400, '직전 기간의 시작일은 0001년 1월 1일 이후여야 합니다.', 'INVALID_INPUT', [
      'from',
    ]);
  }
  return {
    ...current,
    from: new Date(start - duration).toISOString().slice(0, 10),
    to: new Date(start - dayMs).toISOString().slice(0, 10),
  };
}

const count = z.int().nonnegative();
const transaction = z.object({ count, amount: count });
export const metricsTotals = z.object({
  newMembers: count,
  postedProjects: count,
  contractsByStatus: z.array(z.object({ status: z.enum(ContractStatus), count })),
  approvals: transaction,
  refunds: transaction,
  settlements: transaction.extend({ feeAmount: count, netAmount: count }),
});
// 기본 응답의 필드는 유지한다. 직전 기간을 요청한 경우에만 같은 형식의 집계를 한 번 더 제공한다.
const period = filters.extend(metricsTotals.shape).meta({ id: 'MetricsPeriod' });
export const metricsResult = period.extend({ previous: period.optional() }).meta({ id: 'AdminMetrics' });
