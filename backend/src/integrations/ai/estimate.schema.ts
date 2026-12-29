/*
 * integrations/ai는 프로젝트 설명을 견적 항목으로 변환하고 분석 결과의 형식을 검사한다.
 * 로컬과 비공개 실행기의 Codex 결과에서 작업명, 수량, 단가와 산정 근거를 같은 규칙으로 검사한다.
 */

import { z } from 'zod';

// 각 항목은 작업 이름, 수량, 하나당 가격과 근거를 갖는다. 전체 금액은 서버가 수량과 단가를 곱해 다시 계산한다.
export const estimateOutput = z.object({
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        quantity: z.number().int().min(1).max(1000),
        unitPrice: z.number().int().positive().max(1_000_000_000),
        reason: z.string().trim().min(1).max(350),
      }),
    )
    .min(1)
    .max(20),
});

// 검사 규칙에서 배열 원소 하나의 타입을 가져온다. 항목의 필드가 바뀌어도 타입을 따로 고칠 필요가 없다.
export type EstimateLine = z.infer<typeof estimateOutput>['items'][number];
