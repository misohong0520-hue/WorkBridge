/*
 * modules/moderation은 신고 접수·처리와 회원 이용 제한을 관리한다.
 * 이 파일은 회원 경로와 신고·회원 담당자 경로를 나누고 본문 검사가 끝난 요청을 컨트롤러에 연결한다.
 */

import { type RequestHandler, Router } from 'express';

import { requireAdmin } from '../../middleware/admin.middleware.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import * as controller from './moderation.controller.js';
import { decisionSchema, fileSchema, restrictionSchema } from './moderation.schema.js';

/** 신고 내용과 내부 처리 사유를 다른 사용자나 중간 서버가 재사용하지 않도록 응답 저장을 막는다. */
const preventCaching: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
};

export const moderationRouter = Router();
const signedIn = [preventCaching, requireAuth];
const memberAdmin = [...signedIn, requireAdmin('MEMBERS')];
const reportAdmin = [...signedIn, requireAdmin('REPORTS')];

moderationRouter.post('/reports', signedIn, validate(fileSchema), controller.fileReport);
moderationRouter.get('/me/reports', signedIn, controller.myReports);
moderationRouter.get('/admin/reports', reportAdmin, controller.reviewQueue);
moderationRouter.patch(
  '/admin/reports/:id',
  reportAdmin,
  validate(decisionSchema),
  controller.reviewReport,
);
moderationRouter.get('/admin/reports/:id/history', reportAdmin, controller.reportHistory);
moderationRouter.get('/admin/members', memberAdmin, controller.members);
moderationRouter.patch(
  '/admin/members/:id/restriction',
  memberAdmin,
  validate(restrictionSchema),
  controller.restrictMember,
);
moderationRouter.get('/admin/members/:id/history', memberAdmin, controller.memberHistory);
