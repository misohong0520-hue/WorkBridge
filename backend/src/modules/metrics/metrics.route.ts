/*
 * modules/metrics 폴더는 관리자 대시보드에 표시할 기간별 회원·공고·계약·결제 통계를 제공한다.
 * 이 파일은 통계 조회 권한이 있는 관리자만 집계 API에 접근하도록 인증과 권한 검사를 연결한다.
 */

import { type RequestHandler, Router } from 'express';

import { requireAdmin } from '../../middleware/admin.middleware.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { metricsQuery, resolveRange } from './metrics.schema.js';
import { getMetrics } from './metrics.service.js';

/** 요청한 기간과 거래 구분, 계약 상태를 검증하고 생략한 조건에 기본값을 채워 집계 결과를 반환한다. */
const showMetrics: RequestHandler = async (req, res) => {
  const filters = resolveRange(metricsQuery.parse(req.query));
  res.json(await getMetrics(req.user.id, filters));
};
export const metricsRouter = Router();
metricsRouter.get('/admin/metrics', requireAuth, requireAdmin('METRICS'), showMetrics);
