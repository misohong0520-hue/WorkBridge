/*
 * modules/direct-invitations는 회원이 주고받는 직접 의뢰와 응답을 관리한다.
 * 이 파일은 세션의 회원 ID와 검증한 입력을 서비스에 전달하고 목록, 의뢰 번호 또는 계약 번호를 응답한다.
 */
import type { RequestHandler } from 'express';

import { resourceId } from '../projects/project.schema.js';
import { getInvitationHistory, listInvitations } from './invitation.query.js';
import { type InvitationDecision, invitationQuery } from './invitation.schema.js';
import { respondToInvitation, sendInvitation } from './invitation.service.js';

/** 기존 클라이언트가 사용하는 전체 배열 형식으로 본인 내역만 돌려준다. */
export const list: RequestHandler = async (req, res) => {
  res.json(await listInvitations(req.user.id));
};

/** 방향과 상태, 이전 페이지의 마지막 의뢰 번호를 검사한 뒤 한 페이지를 조회한다. */
export const history: RequestHandler = async (req, res) => {
  const query = invitationQuery.parse(req.query);
  res.json(await getInvitationHistory(req.user.id, query));
};

/** 발신자는 로그인한 회원으로 고정하고 새 의뢰가 저장된 뒤에만 201로 응답한다. */
export const send: RequestHandler = async (req, res) => {
  res.status(201).json(await sendInvitation(req.user.id, req.body));
};

/** 각 경로에 지정된 동작과 의뢰 번호를 넘긴다. 수락할 때만 협상을 시작할 계약 번호가 생긴다. */
export function respond(decision: InvitationDecision): RequestHandler {
  return async (req, res) => {
    const id = resourceId.parse(req.params.id);
    res.json(await respondToInvitation(req.user.id, id, decision));
  };
}
