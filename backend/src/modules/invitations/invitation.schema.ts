/*
 * modules/invitations 폴더는 의뢰인이 특정 프리랜서에게 보낸 직접 의뢰와 그 응답을 관리한다.
 * 이 파일은 발송에 필요한 공고 ID와 버전, 수신자 ID, 메시지를 검사하고 허용할 답변 종류를 정의한다.
 */

import { z } from 'zod';

import { resourceId } from '../projects/project.schema.js';

export const invitationSchema = z.strictObject({
  projectId: resourceId,
  // 사용자가 화면에서 본 공고의 버전이다. 의뢰 버튼을 누르기 전에 조건이 바뀌면 이전 내용으로 발송하지 않는다.
  projectVersion: z.int().positive(),
  freelancerId: resourceId,
  message: z.string().trim().min(1, '의뢰 내용을 작성해 주세요.').max(1000),
});

export type InvitationInput = z.infer<typeof invitationSchema>;
// 수락과 거절은 받은 사람이, 철회는 보낸 사람이 선택하는 동작이다.
export const invitationDecision = z.enum(['accept', 'decline', 'withdraw']);
export type InvitationDecision = z.infer<typeof invitationDecision>;
