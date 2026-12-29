/*
 * modules/moderation 폴더는 회원 신고 접수와 검토, 이용 제한·해제 및 관리자 조치 이력을 관리한다.
 * 이 파일은 신고 사유와 목록 조회 조건을 검사하고 신고의 각 단계에서 허용하는 다음 상태를 정한다.
 */

import { z } from 'zod';

import { profileIdSchema } from '../profile/profile.schema.js';

const reason = z.string().trim().min(5, '사유를 5자 이상 작성하세요.').max(1000);
export const fileSchema = z.strictObject({ targetId: profileIdSchema, reason });
export const decisionSchema = z.strictObject({
  status: z.enum(['REVIEWING', 'ACTIONED', 'DISMISSED', 'CLOSED']),
  reason,
});
export const restrictionSchema = z.strictObject({ restricted: z.boolean(), reason });
export const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(100000).default(1) });
export const memberQuery = pageSchema.extend({ search: z.string().trim().max(100).default('') });
export const reportStatus = z.enum(['RECEIVED', 'REVIEWING', 'ACTIONED', 'DISMISSED', 'CLOSED']);
export const queueQuery = pageSchema.extend({ status: reportStatus.optional() });
// 접수 후 검토를 거쳐 조치 또는 기각을 결정한다. 종결된 신고는 더 이상 상태를 바꿀 수 없다.
export const reportTransitions: Record<z.infer<typeof reportStatus>, readonly string[]> = {
  RECEIVED: ['REVIEWING'],
  REVIEWING: ['ACTIONED', 'DISMISSED'],
  ACTIONED: ['CLOSED'],
  DISMISSED: ['CLOSED'],
  CLOSED: [],
};
