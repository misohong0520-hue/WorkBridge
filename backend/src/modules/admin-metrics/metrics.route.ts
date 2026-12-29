/*
 * modules/admin-metrics는 관리자에게 기간별 회원·공고·거래·결제 통계를 제공한다.
 * 이 파일은 로그인과 통계 권한을 확인한 요청만 조회 컨트롤러에 연결한다.
 */

import { Router } from 'express';

import { requireAdmin } from '../../middleware/admin.middleware.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { showMetrics } from './metrics.controller.js';

export const metricsRouter = Router();
metricsRouter.get('/admin/metrics', requireAuth, requireAdmin('METRICS'), showMetrics);
