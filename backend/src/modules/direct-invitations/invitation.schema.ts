/*
 * modules/direct-invitations 폴더는 의뢰인이 특정 프리랜서에게 보낸 직접 의뢰와 그 응답을 관리한다.
 * 이 파일은 발송에 필요한 공고와 수신자, 의뢰 내용, 이력 조회 조건과 답변 종류를 정의한다.
 */

import { z } from 'zod';

import { resourceId } from '../projects/project.schema.js';

export const invitationSchema = z.strictObject({
  projectId: resourceId,
  // 사용자가 화면에서 본 공고의 버전이다. 의뢰 버튼을 누르기 전에 조건이 바뀌면 이전 내용으로 발송하지 않는다.
  projectVersion: z.int().positive(),
  freelancerId: resourceId,
  message: z
    .string()
    .trim()
    .min(1, '의뢰 내용을 작성해 주세요.')
    .max(1000, '의뢰 내용은 1,000자까지 입력해 주세요.'),
});

export type InvitationInput = z.infer<typeof invitationSchema>;
// 수락과 거절은 받은 사람이, 철회는 보낸 사람이 선택하는 동작이다.
export const invitationDecision = z.enum(['accept', 'decline', 'withdraw']);
export type InvitationDecision = z.infer<typeof invitationDecision>;

// EXPIRED는 공고와 지원서의 현재 상태로 계산한다. 이미 결정된 의뢰는 원래 결과를 유지한다.
export const invitationStatus = z.enum(['PENDING', 'ACCEPTED', 'DECLINED', 'WITHDRAWN', 'EXPIRED']);
export const expirationReason = z.enum([
  'PROJECT_UNAVAILABLE',
  'PROJECT_CHANGED',
  'RECRUITMENT_ENDED',
  'APPLICATION_REJECTED',
]);
export const invitationQuery = z.strictObject({
  direction: z.enum(['sent', 'received']).optional(),
  status: invitationStatus.optional(),
  cursor: resourceId.optional(),
});
export type InvitationQuery = z.infer<typeof invitationQuery>;
