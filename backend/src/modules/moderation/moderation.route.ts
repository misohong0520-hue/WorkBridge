/*
 * modules/moderation 폴더는 회원 신고 접수와 검토, 이용 제한·해제 및 관리자 조치 이력을 관리한다.
 * 이 파일은 일반 회원의 신고 경로와 신고·회원 담당자의 관리 경로에 서로 다른 권한 검사를 연결한다.
 */

import { Router } from 'express';

import { requireAdmin } from '../../middleware/admin.middleware.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { profileIdSchema } from '../profile/profile.schema.js';
import {
  decisionSchema,
  fileSchema,
  memberQuery,
  pageSchema,
  queueQuery,
  restrictionSchema,
} from './moderation.schema.js';
import * as service from './moderation.service.js';

export const moderationRouter = Router();
// 신고를 처리할 수 있는 사람이 회원 이용 제한까지 변경할 수 있는지는 별도 권한으로 확인한다.
const memberAdmin = requireAdmin('MEMBERS');
const reportAdmin = requireAdmin('REPORTS');
// 신고 대상과 사유는 본문에서 검사하고 신고자 ID는 로그인 세션에서 가져온다.
moderationRouter.post('/reports', requireAuth, async (req, res) => {
  res.status(201).json(await service.fileReport(req.user.id, fileSchema.parse(req.body)));
});
// 내 신고 내역은 본인이 접수한 건만 조회하도록 일반 회원용 조건을 넘긴다.
moderationRouter.get('/me/reports', requireAuth, async (req, res) => {
  res.json(await service.reports(req.user.id, pageSchema.parse(req.query), false));
});
// 신고 담당자는 처리 상태별로 목록을 살펴보고 아래 경로에서 다음 단계와 사유를 기록할 수 있다.
moderationRouter.get('/admin/reports', requireAuth, reportAdmin, async (req, res) => {
  res.json(await service.reports(req.user.id, queueQuery.parse(req.query), true));
});
moderationRouter.patch('/admin/reports/:id', requireAuth, reportAdmin, async (req, res) => {
  res.json(
    await service.reviewReport(
      req.user.id,
      profileIdSchema.parse(req.params.id),
      decisionSchema.parse(req.body),
    ),
  );
});
// 회원 담당자는 이름이나 ID로 대상을 찾고 제한 여부와 사유를 제출한다.
moderationRouter.get('/admin/members', requireAuth, memberAdmin, async (req, res) => {
  res.json(await service.members(req.user.id, memberQuery.parse(req.query)));
});
moderationRouter.patch('/admin/members/:id/restriction', requireAuth, memberAdmin, async (req, res) => {
  res.json(
    await service.restrictMember(
      req.user.id,
      profileIdSchema.parse(req.params.id),
      restrictionSchema.parse(req.body),
    ),
  );
});
// 같은 이력 조회 서비스를 사용해도 대상 종류에 따라 필요한 관리 권한이 다르다.
moderationRouter.get('/admin/members/:id/history', requireAuth, memberAdmin, async (req, res) => {
  res.json(await service.audit(req.user.id, profileIdSchema.parse(req.params.id), 'MEMBER'));
});
moderationRouter.get('/admin/reports/:id/history', requireAuth, reportAdmin, async (req, res) => {
  res.json(await service.audit(req.user.id, profileIdSchema.parse(req.params.id), 'REPORT'));
});
