/*
 * modules/contract-reviews 폴더는 완료한 계약의 의뢰인과 프리랜서가 상대방에게 남기는 후기를 처리한다.
 * 이 파일은 로그인 정보와 경로에서 작성자와 계약을 정하고, 저장된 후기를 생성 응답으로 보낸다.
 */

import type { Request, Response } from 'express';

import { idSchema } from '../contracts/contract.schema.js';
import { createReview } from './review.service.js';

/** 계약 ID를 검사한 뒤 세션의 작성자 ID와 검증된 후기 내용을 전달한다. 저장에 성공하면 201과 새 후기를 반환한다. */
export async function postReview(req: Request, res: Response) {
  res.status(201).json(await createReview(req.user!.id, idSchema.parse(req.params.id), req.body));
}
