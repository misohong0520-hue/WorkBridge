/*
 * features/contracts 폴더는 조건 협상부터 서명, 납품과 검수까지 계약 진행에 필요한 기능을 모은다.
 * 이 파일은 협상 조건과 서명 동의, 결과물 제출 폼의 입력 규칙과 검증 후 타입을 정의한다.
 */

import { z } from 'zod';

export const minContractAmount = 100;

/** 제안 금액은 결제 가능한 최소액부터, 기간은 하루부터 정수로 받는다. 범위는 양끝 공백을 빼고 검사한다. */
export const offerSchema = z.object({
  amount: z.number().int().min(minContractAmount).max(1_000_000_000),
  duration: z.number().int().min(1).max(3650),
  scope: z.string().trim().min(2).max(4000),
});

/** 서명자 이름을 입력하고 동의란을 실제로 선택한 경우에만 서명 요청으로 넘긴다. */
export const signSchema = z.object({
  name: z.string().trim().min(1).max(60),
  // boolean은 false도 유효한 값으로 본다. refine으로 값이 true인 경우만 통과시킨다.
  consent: z.boolean().refine((value) => value),
});

/** 검수 안내는 필수다. 결과물 주소는 비워 둘 수 있고, 입력한다면 HTTPS 주소여야 한다. */
export const deliverySchema = z.object({
  message: z.string().trim().min(2).max(3000),
  url: z.union([z.literal(''), z.url({ protocol: /^https$/ }).max(1500)]),
});

// z.infer는 위 검사를 통과한 결과의 타입을 만든다. 폼마다 금액·기간 등의 타입을 다시 적을 필요가 없다.
export type OfferFields = z.infer<typeof offerSchema>;
export type SignFields = z.infer<typeof signSchema>;
export type DeliveryFields = z.infer<typeof deliverySchema>;
