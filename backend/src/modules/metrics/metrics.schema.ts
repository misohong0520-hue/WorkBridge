/*
 * modules/metrics 폴더는 관리자 대시보드에 표시할 기간별 회원·공고·계약·결제 통계를 제공한다.
 * 이 파일은 조회 가능한 날짜와 거래 구분을 정하고 응답에 들어가는 건수, 금액, 수수료와 순지급액을 검증한다.
 */

import { z } from 'zod';

import { ContractStatus } from '../../generated/prisma/enums.js';

// ISO 날짜 형태를 확인한 다음 DB에서 처리할 수 없는 0년을 제외한다.
const date = z.iso.date().refine((value) => value >= '0001-01-01', '날짜를 확인해 주세요.');
const filters = z.strictObject({
  from: date,
  to: date,
  scope: z.enum(['ALL', 'TEST', 'SEED']),
  status: z.enum(ContractStatus).optional(),
});
// 시작일과 종료일은 함께 입력하거나 둘 다 생략한다. 같은 날을 지정하면 하루만 집계한다.
export const metricsQuery = filters
  .partial()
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
export const metricsResult = filters.extend(metricsTotals.shape).meta({ id: 'AdminMetrics' });
