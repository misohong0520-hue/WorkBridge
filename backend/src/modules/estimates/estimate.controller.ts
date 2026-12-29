/*
 * modules/estimates 폴더는 공고 초안의 기능과 수량을 검토하고 견적을 산출해 예산에 반영한다.
 * 이 파일은 로그인한 작성자의 요청을 기능 미리보기, 새 견적 생성, 예산 반영으로 나누어 처리한다.
 */

import type { Request, Response } from 'express';

import { idSchema } from '../contracts/contract.schema.js';
import * as service from './estimate.service.js';

/** 공고 ID와 사용자가 확인한 초안 버전, 선택한 작업 목록을 전달하고 저장된 견적을 201로 응답한다. */
export async function createEstimate(req: Request, res: Response) {
  res
    .status(201)
    .json(
      await service.createEstimate(
        req.user!.id,
        idSchema.parse(req.params.id),
        req.body.version,
        req.body.work,
      ),
    );
}

/** 공고 ID로 작성 중인 초안을 찾아 분석 전에 확인할 기능 목록과 버전을 보낸다. */
export async function preview(req: Request, res: Response) {
  res.json(await service.previewEstimate(req.user.id, idSchema.parse(req.params.id)));
}

/** 경로에서 견적 ID를 읽어 예산 반영을 요청하고 변경된 예산과 새 초안 버전을 반환한다. */
export async function applyEstimate(req: Request, res: Response) {
  res.json(await service.applyEstimate(req.user!.id, idSchema.parse(req.params.id)));
}
