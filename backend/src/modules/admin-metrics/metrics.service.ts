/*
 * modules/admin-metrics는 관리자 대시보드의 기간별 통계를 제공한다.
 * 이 파일은 조회할 기간을 정하고 DB 집계에서 마켓 예시 자료를 구분해 컨트롤러에 돌려준다.
 */

import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { type MetricsRow, readMetrics } from './metrics.query.js';
import { type Comparison, type MetricsFilters, metricsTotals, previousRange } from './metrics.schema.js';

/** 고정된 예시 자료를 회원 활동에서 초기 등록 자료로 옮긴다. 집계 오류는 사용자의 입력 오류와 구별한다. */
function summarize(filters: MetricsFilters, row: MetricsRow) {
  const result = metricsTotals.safeParse(row.totals);
  if (!result.success) throw new AppError(500, '통계 결과를 확인할 수 없습니다.', 'INVALID_METRICS');
  // 예시 회원이 직접 작성한 공고와 거래는 일반 활동에 남겨 두고 고정 번호의 회원·공고만 보정한다.
  const adjustment = { ALL: 0, TEST: -1, SEED: 1 }[filters.scope];
  const totals = result.data;
  totals.newMembers += adjustment * row.marketMembers;
  totals.postedProjects += adjustment * row.marketProjects;
  if (totals.newMembers < 0 || totals.postedProjects < 0) {
    throw new AppError(500, '예시 자료의 집계가 일치하지 않습니다.', 'INVALID_METRICS');
  }
  return { ...filters, ...totals };
}

/** 비교 요청에만 직전 기간을 추가한다. 권한 회수 등으로 집계가 빠지면 일부 결과도 노출하지 않는다. */
export async function getMetrics(userId: string, filters: MetricsFilters, compare?: Comparison) {
  const previous = compare === 'previous' ? previousRange(filters) : undefined;
  const rows = await withActor(userId, (tx) => readMetrics(tx, filters, previous));
  if (rows.length !== (previous ? 2 : 1)) {
    throw new AppError(403, '통계 조회 권한이 없습니다.', 'FORBIDDEN');
  }
  const current = summarize(filters, rows[0]);
  return previous ? { ...current, previous: summarize(previous, rows[1]) } : current;
}
