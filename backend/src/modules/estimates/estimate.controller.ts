/*
 * modules/estimates 폴더는 공고 초안의 기능과 수량을 검토하고 견적을 산출해 예산에 반영한다.
 * 이 파일은 요청을 작업 미리보기, 분석, 이력과 상세 조회, 예산 반영으로 나눠 각 서비스에 전달한다.
 */

import type { Request, Response } from 'express';

import { idSchema } from '../contracts/contract.schema.js';
import { historyQuerySchema } from './estimate.schema.js';
import * as service from './estimate.service.js';
import * as history from './estimate-history.service.js';

/** 작성 중인 공고의 기능 후보와 수량을 검토해야 하는 항목을 보낸다. */
export async function previewEstimate(req: Request, res: Response) {
  const projectId = idSchema.parse(req.params.id);
  res.json(await service.previewEstimate(req.user.id, projectId));
}

/** 확인한 작업으로 새 견적을 만들면 201, 동일한 기록을 재사용하면 200으로 응답한다. */
export async function createEstimate(req: Request, res: Response) {
  const projectId = idSchema.parse(req.params.id);
  const { estimate, reused } = await service.createEstimate(req.user.id, projectId, req.body);
  res.status(reused ? 200 : 201).json(estimate);
}

/** 본인 공고와 직전 페이지의 마지막 견적 번호로 다음 이력을 조회한다. */
export async function listEstimates(req: Request, res: Response) {
  const projectId = idSchema.parse(req.params.id);
  const { cursor } = historyQuerySchema.parse(req.query);
  res.json(await history.listEstimates(req.user.id, projectId, cursor));
}

/** 선택한 견적 번호로 저장 당시 작업과 금액을 반환한다. */
export async function getEstimate(req: Request, res: Response) {
  const estimateId = idSchema.parse(req.params.id);
  res.json(await history.getEstimate(req.user.id, estimateId));
}

/** 견적 번호만 전달하고 같은 버전의 초안에 반영한 예산과 새 버전을 반환한다. */
export async function applyEstimate(req: Request, res: Response) {
  const estimateId = idSchema.parse(req.params.id);
  res.json(await service.applyEstimate(req.user.id, estimateId));
}
