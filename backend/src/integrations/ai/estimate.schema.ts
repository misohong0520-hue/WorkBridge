/*
 * integrations/ai는 프로젝트 설명을 견적 항목으로 변환하고 분석 결과의 형식을 검사한다.
 * 로컬과 비공개 실행기의 Codex 결과에서 작업명, 수량, 단가와 산정 근거를 같은 규칙으로 검사한다.
 */

import { z } from 'zod';

import { workItem, type WorkItems } from './estimate.scope.js';

// 각 항목은 작업 이름과 설명, 단위, 수량, 하나당 가격과 근거를 갖는다. 전체 금액은 서버가 수량과 단가를 곱해 다시 계산한다.
export const estimateOutput = z.object({
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        description: z.string().trim().min(1).max(200),
        unit: workItem.shape.unit,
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

/** 사용자에게 제시한 범위와 응답을 대조한다. 순서가 달라도 기능별 수량과 단위가 모두 같아야 한다. */
export function matchesWork(items: EstimateLine[], work: WorkItems) {
  return (
    items.length === work.length &&
    work.every(({ name, quantity, unit }) =>
      items.some((line) => line.name === name && line.quantity === quantity && line.unit === unit),
    )
  );
}

/** 과거 견적에 단위나 설명이 없어도 동일한 방식으로 단가와 수량을 곱해 합산한다. */
export function sumEstimate(items: Pick<EstimateLine, 'quantity' | 'unitPrice'>[]) {
  return items.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
}
