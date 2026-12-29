/*
 * modules/moderation은 신고 접수·처리와 회원 이용 제한을 관리한다.
 * 이 파일은 요청 본문과 목록 조건을 검사하고 신고 단계별로 가능한 결정과 공개 범위를 구분한다.
 */

import { z } from 'zod';

import { ReportStatus } from '../../generated/prisma/enums.js';
import { profileIdSchema } from '../profile/profile.schema.js';

// DB에서 글자 수를 셀 때 이모지 한 글자가 두 글자로 계산되지 않도록 입력 단계에서도 확인한다.
const reason = z
  .string()
  .trim()
  .min(5, '사유를 5자 이상 작성하세요.')
  .max(1000, '사유는 1,000자까지 입력하세요.')
  .refine((value) => Array.from(value).length >= 5, '사유를 5자 이상 작성하세요.')
  .refine((value) => !value.includes('\0'), '사유에 사용할 수 없는 문자가 있습니다.');
export const reportStatus = z.enum(ReportStatus);
export const fileSchema = z.strictObject({ targetId: profileIdSchema, reason });
export const decisionSchema = z.strictObject({
  status: reportStatus.exclude(['RECEIVED']),
  expectedStatus: reportStatus.optional(),
  reason,
});
export const restrictionSchema = z.strictObject({ restricted: z.boolean(), reason });

// 쿼리의 페이지는 1부터 시작하는 정수다. 반복된 값, 소수나 지수 표기가 다른 페이지로 바뀌는 것을 막는다.
const page = z
  .preprocess(
    (value) => (typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value),
    z.int().min(1).max(100000),
  )
  .default(1);
export const queueQuery = z.strictObject({ page, status: reportStatus.optional() });
export const memberQuery = z.strictObject({
  page,
  // 신고 카드에서 회원 관리로 이동할 때 프로필에서 허용한 회원 번호 전체를 검색할 수 있어야 한다.
  search: z
    .string()
    .trim()
    .max(128)
    .refine((value) => !value.includes('\0'))
    .default(''),
  state: z.enum(['ACTIVE', 'RESTRICTED']).optional(),
});

export type Decision = z.infer<typeof decisionSchema>;
export type ReportInput = z.infer<typeof fileSchema>;
export type Restriction = z.infer<typeof restrictionSchema>;
export type MemberQuery = z.infer<typeof memberQuery>;
export type ReportQuery = z.infer<typeof queueQuery>;

const reportTransitions: Record<ReportStatus, readonly Decision['status'][]> = {
  RECEIVED: ['REVIEWING'],
  REVIEWING: ['ACTIONED', 'DISMISSED'],
  ACTIONED: ['CLOSED'],
  DISMISSED: ['CLOSED'],
  CLOSED: [],
};

/** 사용자가 본 단계와 실제 단계가 같고 다음 조치가 허용되는지 확인한다. 기존 요청은 현재 단계로만 검사한다. */
export function canReviewReport(current: ReportStatus, decision: Decision) {
  if (decision.expectedStatus && decision.expectedStatus !== current) return false;
  return reportTransitions[current].includes(decision.status);
}

/** 신고자에게는 조치·기각 사유만 공개한다. 검토와 종결 메모는 이력에만 남기고 기존 공개 결과를 유지한다. */
export function publicResult({ status, reason }: Decision) {
  if (status === 'ACTIONED' || status === 'DISMISSED') return reason;
  return undefined;
}
