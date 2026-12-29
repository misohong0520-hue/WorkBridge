/*
 * modules/estimates 폴더는 공고 초안의 기능과 수량을 검토하고 견적을 산출해 예산에 반영한다.
 * 이 파일은 인증과 프로필 검사를 모든 견적 경로에 연결하고 외부 분석을 요청하는 경로에 호출 제한을 둔다.
 */

import { type RequestHandler, Router } from 'express';
import { rateLimit } from 'express-rate-limit';

import { requireAuth } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { requireProfile } from '../projects/project.permission.js';
import * as controller from './estimate.controller.js';
import { createEstimateSchema } from './estimate.schema.js';

const limitEstimates = rateLimit({
  windowMs: 60_000,
  limit: 5,
  /** 로그인한 회원 ID로 요청을 구분해 한 회원이 여러 창을 사용해도 분당 다섯 번의 생성 한도를 공유한다. */
  keyGenerator: (req) => req.user.id,
  message: { code: 'RATE_LIMIT', message: '견적 요청이 많습니다. 1분 후 다시 시도해 주세요.' },
});

export const estimateRouter = Router();
// 본인 초안과 견적 이력이 브라우저나 중간 서버의 캐시에 남지 않도록 한다.
const noStore: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
};
const member = [requireAuth, requireProfile, noStore];

// 분석 범위 미리보기와 견적 생성을 분리해 사용자가 기능 목록을 검토할 때마다 분석 요청 한도가 줄어들지 않게 한다.
estimateRouter.get('/projects/:id/estimate-scope', member, controller.previewEstimate);
estimateRouter.post(
  '/projects/:id/estimates',
  member,
  limitEstimates,
  validate(createEstimateSchema),
  controller.createEstimate,
);
estimateRouter.get('/projects/:id/estimates', member, controller.listEstimates);
estimateRouter.get('/estimates/:id', member, controller.getEstimate);
estimateRouter.post('/estimates/:id/apply', member, controller.applyEstimate);
