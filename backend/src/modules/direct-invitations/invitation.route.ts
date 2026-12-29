/*
 * modules/direct-invitations 폴더는 의뢰인이 특정 프리랜서에게 보낸 직접 의뢰와 그 응답을 관리한다.
 * 이 파일은 직접 의뢰의 목록 조회, 발송, 수락·거절·철회 요청에 인증과 입력 검사를 연결한다.
 */

import { type RequestHandler, Router } from 'express';

import { requireAuth } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { requireProfile } from '../projects/project.permission.js';
import * as controller from './invitation.controller.js';
import { invitationDecision, invitationSchema } from './invitation.schema.js';

/** 의뢰 내용과 상대방 정보가 브라우저나 중간 서버의 캐시에 남지 않게 한다. */
const noStore: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
};

export const invitationRouter = Router();
const member = [requireAuth, noStore];
const participant = [...member, requireProfile];

invitationRouter.get('/me/invitations', member, controller.list);
invitationRouter.get('/me/invitations/history', member, controller.history);
invitationRouter.post('/invitations', participant, validate(invitationSchema), controller.send);

// 의뢰를 받은 회원만 수락·거절하고 보낸 회원만 철회할 수 있는지는 서비스에서 다시 확인한다.
for (const decision of invitationDecision.options) {
  invitationRouter.post('/invitations/:id/' + decision, participant, controller.respond(decision));
}
