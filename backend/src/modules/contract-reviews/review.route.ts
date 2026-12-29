/*
 * modules/contract-reviews 폴더는 완료한 계약의 의뢰인과 프리랜서가 상대방에게 남기는 후기를 처리한다.
 * 이 파일은 계약별 후기 등록 경로에서 인증과 본문 검사를 차례로 거친 뒤 등록 요청을 컨트롤러에 넘긴다.
 */

import { Router } from 'express';

import { requireAuth } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { postReview } from './review.controller.js';
import { reviewSchema } from './review.schema.js';

export const reviewRouter = Router();
reviewRouter.post('/contracts/:id/reviews', requireAuth, validate(reviewSchema), postReview);
