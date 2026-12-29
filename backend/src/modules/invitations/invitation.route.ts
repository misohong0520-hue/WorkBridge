/*
 * modules/invitations 폴더는 의뢰인이 특정 프리랜서에게 보낸 직접 의뢰와 그 응답을 관리한다.
 * 이 파일은 직접 의뢰의 목록 조회, 발송, 수락·거절·철회 요청에 인증과 입력 검사를 연결한다.
 */

import { Router } from 'express';

import { requireAuth } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { requireProfile } from '../projects/project.permission.js';
import { resourceId } from '../projects/project.schema.js';
import { invitationDecision, invitationSchema } from './invitation.schema.js';
import { listInvitations, respondToInvitation, sendInvitation } from './invitation.service.js';

export const invitationRouter = Router();
// 로그인한 회원이 보낸 의뢰와 받은 의뢰를 하나의 목록으로 응답한다.
invitationRouter.get('/me/invitations', requireAuth, async (req, res) => {
  res.json(await listInvitations(req.user.id));
});
// 프로필이 있는 회원만 의뢰를 보낼 수 있다. 공고와 수신자, 메시지를 검증한 뒤 새 의뢰 ID와 201 상태 코드를 반환한다.
invitationRouter.post(
  '/invitations',
  requireAuth,
  requireProfile,
  validate(invitationSchema),
  async (req, res) => {
    res.status(201).json(await sendInvitation(req.user.id, req.body));
  },
);
// 스키마에 정의된 결정마다 경로를 만든다. 어떤 당사자가 그 결정을 내릴 수 있는지는 서비스에서 검사한다.
for (const decision of invitationDecision.options) {
  invitationRouter.post(
    '/invitations/:id/' + decision,
    requireAuth,
    requireProfile,
    async (req, res) => {
      res.json(await respondToInvitation(req.user.id, resourceId.parse(req.params.id), decision));
    },
  );
}
