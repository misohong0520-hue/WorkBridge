/*
 * modules/admin-metrics는 관리자가 볼 수 있는 합계만 조회한다.
 * 이 파일은 서비스가 정한 한두 기간을 같은 시점에 읽고 기간별 마켓 예시 회원·공고 수도 함께 돌려준다.
 */

import { Prisma } from '../../generated/prisma/client.js';
import type { MetricsFilters } from './metrics.schema.js';

export type MetricsRow = { totals: unknown; marketMembers: number; marketProjects: number };

/** 요청한 순서대로 집계한다. DB가 권한을 거부한 기간은 결과에서 빠지므로 서비스에서 행 수를 확인한다. */
export function readMetrics(
  tx: Prisma.TransactionClient,
  current: MetricsFilters,
  previous?: MetricsFilters,
) {
  const { scope, status } = current;
  const periods = previous ? [current, previous] : [current];
  // 순번을 함께 보내면 DB가 처리한 순서와 상관없이 선택 기간이 첫 번째 행으로 돌아온다.
  const ranges = periods.map(
    ({ from, to }, index) => Prisma.sql`(${index}::int, ${from}::date, ${to}::date)`,
  );
  // 두 기간의 집계 사이에 거래 상태가 바뀌어도 같은 자료를 보도록 한 SQL 문에서 처리한다.
  // 기존 집계 함수가 구분하지 않는 마켓의 고정 번호만 별도로 센다. 전체 조회에는 이 보정이 필요 없다.
  return tx.$queryRaw<MetricsRow[]>`
    WITH periods(position, day_from, day_to) AS (VALUES ${Prisma.join(ranges)}),
    report AS MATERIALIZED (
      SELECT position,
        public.wb_metrics(day_from, day_to, ${scope}::text, ${status ?? null}::public."ContractStatus") AS totals,
        day_from::timestamp AT TIME ZONE 'Asia/Seoul' AS start_at,
        (day_to + 1)::timestamp AT TIME ZONE 'Asia/Seoul' AS stop_at
      FROM periods
    )
    SELECT totals,
      (SELECT count(*)::int FROM public.users
       WHERE ${scope !== 'ALL'} AND id ~ '^wb-market-(client|freelancer)-[0-9]+$'
         AND created_at >= start_at AND created_at < stop_at) AS "marketMembers",
      (SELECT count(*)::int FROM public.projects
       WHERE ${scope !== 'ALL'} AND id ~ '^wb-market-project-[0-9]+$'
         AND status <> 'DRAFT' AND deleted_at IS NULL
         AND created_at >= start_at AND created_at < stop_at) AS "marketProjects"
    FROM report WHERE totals IS NOT NULL ORDER BY position
  `;
}
