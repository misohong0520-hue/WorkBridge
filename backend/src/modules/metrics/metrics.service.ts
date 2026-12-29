/*
 * modules/metrics 폴더는 관리자 대시보드에 표시할 기간별 회원·공고·계약·결제 통계를 제공한다.
 * 이 파일은 DB 집계 결과를 확인하고 새로 추가된 예시 회원과 공고의 건수를 거래 구분에 맞춰 조정한다.
 */

import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { metricsTotals, resolveRange } from './metrics.schema.js';

type MetricsRow = { totals: unknown; marketMembers: number; marketProjects: number };

/**
 * 관리자 ID와 조회 조건을 적용해 통계를 읽고 권한이 없어 합계가 반환되지 않으면 403으로 중단한다.
 * 집계값을 검증한 뒤 적용한 조회 조건과 함께 반환한다.
 */
export function getMetrics(userId: string, filters: ReturnType<typeof resolveRange>) {
  return withActor(userId, async (tx) => {
    const { from, to, scope, status } = filters;
    // wb_metrics가 인식하지 않는 신규 시드만 동일한 조회 시점과 한국 날짜 범위에서 재분류한다.
    // 시연 계정으로 직접 생성한 공고와 거래는 기존대로 TEST에 남긴다.
    // 전체 건수는 두고 예시 데이터만 TEST에서 빼고 SEED에 더한다. 종료일은 다음 날 자정 직전까지 포함한다.
    const adjustment = { ALL: 0, TEST: -1, SEED: 1 }[scope];
    const [row] = await tx.$queryRaw<MetricsRow[]>`
      WITH report AS MATERIALIZED (
        SELECT public.wb_metrics(
          ${from}::date, ${to}::date, ${scope}::text, ${status ?? null}::public."ContractStatus"
        ) AS totals,
        ${from}::date::timestamp AT TIME ZONE 'Asia/Seoul' AS start_at,
        (${to}::date + 1)::timestamp AT TIME ZONE 'Asia/Seoul' AS stop_at
      )
      SELECT totals,
        (SELECT count(*)::int FROM public.users
         WHERE ${adjustment !== 0} AND id ~ '^wb-market-(client|freelancer)-[0-9]+$'
           AND created_at >= start_at AND created_at < stop_at) AS "marketMembers",
        (SELECT count(*)::int FROM public.projects
         WHERE ${adjustment !== 0} AND id ~ '^wb-market-project-[0-9]+$'
           AND status <> 'DRAFT' AND deleted_at IS NULL
           AND created_at >= start_at AND created_at < stop_at) AS "marketProjects"
      FROM report WHERE totals IS NOT NULL
    `;
    if (!row?.totals) throw new AppError(403, '통계 조회 권한이 없습니다.', 'FORBIDDEN');
    const totals = metricsTotals.parse(row.totals);
    totals.newMembers += adjustment * row.marketMembers;
    totals.postedProjects += adjustment * row.marketProjects;
    return { ...filters, ...totals };
  });
}
