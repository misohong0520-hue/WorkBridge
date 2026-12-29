/*
 * modules/estimates 폴더는 공고 초안의 기능과 수량을 검토하고 견적을 산출해 예산에 반영한다.
 * 이 파일은 분석 요청의 초안 버전과 작업 목록, 조회 위치, 이전에 저장한 항목의 형식을 검사한다.
 */

import { z } from 'zod';

import { estimateOutput } from '../../integrations/ai/estimate.schema.js';
import { workItems } from '../../integrations/ai/estimate.scope.js';
import { versionSchema } from '../contracts/contract.schema.js';

export const createEstimateSchema = z.strictObject({
  version: versionSchema,
  work: workItems.optional(),
});

export type CreateEstimateInput = z.infer<typeof createEstimateSchema>;

/** 한 번에 한 페이지를 읽고 다음 요청에는 마지막 견적 번호를 사용한다. */
export const historyQuerySchema = z.strictObject({
  cursor: z.string().trim().min(1).max(100).optional(),
});

// 초기 자료에는 설명이나 단위가 없을 수 있다. 새 분석 결과에는 두 항목 모두 필요하다.
export const storedLines = estimateOutput.shape.items.element
  .partial({ description: true, unit: true })
  .array()
  .min(1);
