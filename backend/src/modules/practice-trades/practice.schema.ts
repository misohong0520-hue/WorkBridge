/*
 * modules/practice-trades 폴더는 예시 공고나 프리랜서를 선택해 혼자 진행하는 거래를 회원별로 관리한다.
 * 이 파일은 지원·직접 의뢰에 쓸 예시 대상과 조건, 단계별 요청 형식, 화면에 공개할 개인 거래 필드를 정의한다.
 */

import { z } from 'zod';

import { contractAmountSchema, signSchema, versionSchema } from '../contracts/contract.schema.js';

// 개인 추천과 지원에서 공고 번호와 작성자 기준을 공유해야 추천 목록에 지원할 수 없는 공고가 섞이지 않는다.
export const marketProjectId = /^wb-market-project-(0[1-9]|1[0-9]|2[0-4])$/;
export const marketClientPrefix = 'wb-market-client-';

const fields = {
  amount: contractAmountSchema,
  duration: z.int().min(1).max(3650),
  scope: z.string().trim().min(2).max(2000),
};
// 지원은 예시 공고의 제목을 사용한다. 직접 의뢰는 프리랜서 ID와 함께 사용자가 정한 제목을 받는다.
export const startSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    ...fields,
    kind: z.literal('APPLY'),
    // 예시 공고 번호 01~24만 받는다. 해당 공고의 실제 모집 여부는 거래를 시작할 때 다시 확인한다.
    targetId: z.string().regex(marketProjectId),
  }),
  z.strictObject({
    ...fields,
    kind: z.literal('DIRECT'),
    // 직접 의뢰에는 예시 프리랜서 번호 01~20을 사용한다.
    targetId: z.string().regex(/^wb-market-freelancer-(0[1-9]|1[0-9]|20)$/),
    title: z.string().trim().min(2).max(100),
  }),
]);
export const orderInput = z.strictObject({ version: versionSchema });
// 모든 동작에서 거래 버전을 확인한다. 실제 카드 승인에 필요한 값은 별도의 결제 스키마에서 검사한다.
export const actionSchema = z.discriminatedUnion('action', [
  signSchema.omit({ drawing: true }).extend({ action: z.literal('SIGN') }),
  orderInput.extend({ action: z.literal('PAY') }),
  orderInput.extend({ action: z.literal('DELIVER'), message: z.string().trim().min(2).max(2000) }),
  orderInput.extend({ action: z.literal('APPROVE') }),
  orderInput.extend({
    action: z.literal('REVIEW'),
    rating: z.int().min(1).max(5),
    comment: z.string().trim().min(2).max(1000),
  }),
]);
export type StartInput = z.infer<typeof startSchema>;
export type PracticeAction = z.infer<typeof actionSchema>;

// 날짜는 ISO 문자열로 제공하고 아직 발생하지 않은 결제·정산의 시각은 null로 표시한다.
export const practiceResult = z
  .object({
    id: z.string(),
    kind: z.enum(['APPLY', 'DIRECT']),
    targetId: z.string(),
    title: z.string(),
    counterpart: z.string(),
    ...fields,
    status: z.enum(['SIGNING', 'SIGNED', 'ACTIVE', 'DELIVERED', 'COMPLETED', 'REVIEWED']),
    version: versionSchema,
    signer: z.string().nullable(),
    provider: z.enum(['MOCK', 'TOSS']).nullable(),
    paymentPending: z.boolean(),
    delivery: z.string().nullable(),
    fee: z.int().nullable(),
    net: z.int().nullable(),
    rating: z.int().nullable(),
    comment: z.string().nullable(),
    partnerRating: z.int().nullable(),
    partnerComment: z.string().nullable(),
    paidAt: z.iso.datetime().nullable(),
    settledAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'Practice' });
