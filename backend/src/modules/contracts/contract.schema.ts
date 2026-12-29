/*
 * modules/contracts 폴더는 계약 조건 협상과 서명부터 작업 진행, 납품과 정산까지 담당한다.
 * 이 파일은 계약 버전과 제안 금액, 서명 동의, 진행률, 납품과 수정 요청에 필요한 값의 형식과 범위를 검증한다.
 */

import { z } from 'zod';

export const idSchema = z.string().trim().min(1).max(100);
export const amountSchema = z.number().int().positive().max(1_000_000_000);
// 일반 금액 규칙에 카드 결제가 가능한 하한을 더해 새 제안과 서명 단계에 함께 사용한다.
export const contractAmountSchema = amountSchema.min(
  100,
  '카드 결제를 위해 계약 금액을 100원 이상 입력해 주세요.',
);
// 화면에서 본 조건의 번호를 받는다. 이곳에서 숫자 형식을 검사하고 계약을 잠근 뒤 최신 번호와 일치하는지 확인한다.
export const versionSchema = z.number().int().nonnegative();

export const endSchema = z.strictObject({
  version: versionSchema,
  reason: z.string().trim().min(2).max(300),
});
export const cancelSchema = endSchema.extend({ contractId: idSchema.optional() });

export const offerSchema = z.strictObject({
  version: versionSchema,
  amount: contractAmountSchema,
  duration: z.number().int().min(1).max(3650),
  scope: z.string().trim().min(2).max(4000),
});

// 동의는 반드시 true여야 한다. 손으로 그린 서명까지 보낸 경우에는 PNG 데이터 URL의 길이와 형식을 검사한다.
export const signSchema = z.strictObject({
  version: versionSchema,
  name: z.string().trim().min(1).max(60),
  consent: z.literal(true),
  drawing: z
    .string()
    .max(70_000)
    .regex(/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/)
    .optional(),
});

export const progressSchema = z.strictObject({
  percent: z.int().min(0).max(100),
  note: z.string().trim().min(1).max(500),
});
export const revisionSchema = z.strictObject({ reason: z.string().trim().min(2).max(1000) });
// 검수 승인에는 확인한 납품 버전을, 재납품에는 수정 대상이 된 직전 버전을 실어 보낸다.
export const approvalSchema = z.strictObject({ version: z.int().positive().optional() });
export const deliverySchema = z.strictObject({
  previousVersion: z.int().positive().optional(),
  message: z.string().trim().min(2).max(3000),
  url: z
    .url({ protocol: /^https$/ })
    .max(1500)
    .optional(),
});

export type OfferInput = z.infer<typeof offerSchema>;
export type SignInput = z.infer<typeof signSchema>;
export type DeliveryInput = z.infer<typeof deliverySchema>;
