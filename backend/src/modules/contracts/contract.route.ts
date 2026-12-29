/*
 * modules/contracts 폴더는 계약 조건 협상과 서명부터 작업 진행, 납품과 정산까지 담당한다.
 * 이 파일은 거래 관련 라우터를 모으고 로그인·입력 확인을 거친 요청을 계약 단계별 처리 함수에 연결한다.
 */

import { Router } from 'express';

import { requireAuth } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { chatRouter } from '../chat/chat.route.js';
import { estimateRouter } from '../estimates/estimate.route.js';
import { paymentRouter } from '../payments/payment.route.js';
import { reviewRouter } from '../reviews/review.route.js';
import * as controller from './contract.controller.js';
import {
  approvalSchema,
  cancelSchema,
  deliverySchema,
  endSchema,
  offerSchema,
  progressSchema,
  revisionSchema,
  signSchema,
} from './contract.schema.js';

export const commerceRouter = Router();

// 같은 거래에서 쓰더라도 대화·견적·결제·후기는 각 기능의 라우터가 입력과 권한을 검사한다.
commerceRouter.use(chatRouter, estimateRouter, paymentRouter, reviewRouter);

// 계약 목록과 상세를 읽은 뒤 사용자가 확인한 계약 버전으로 새 조건을 제안한다.
commerceRouter.get('/contracts', requireAuth, controller.getContracts);
commerceRouter.get('/contracts/:id', requireAuth, controller.getContract);
commerceRouter.post('/contracts/:id/offers', requireAuth, validate(offerSchema), controller.createOffer);

// 제안 한 건의 거절, 협상 전체 종료, 공고 취소는 각각 다른 요청이다.
commerceRouter.post('/offers/:id/accept', requireAuth, controller.acceptOffer);
commerceRouter.post('/offers/:id/reject', requireAuth, controller.rejectOffer);
commerceRouter.post(
  '/contracts/:id/end-negotiation',
  requireAuth,
  validate(endSchema),
  controller.endNegotiation,
);
commerceRouter.post(
  '/projects/:id/cancel',
  requireAuth,
  validate(cancelSchema),
  controller.cancelProject,
);

// 서명은 한 사람씩 저장하고 PDF는 양측이 같은 버전에 서명했을 때만 발급한다.
commerceRouter.post(
  '/contracts/:id/signatures',
  requireAuth,
  validate(signSchema),
  controller.signContract,
);
commerceRouter.get('/contracts/:id/pdf', requireAuth, controller.downloadContractPdf);

// 진행률 기록과 실제 납품은 별개다. 수정 요청은 납품 번호로, 검수 승인은 계약 번호와 납품 버전으로 처리한다.
commerceRouter.get('/contracts/:id/progress', requireAuth, controller.listProgress);
commerceRouter.post(
  '/contracts/:id/progress',
  requireAuth,
  validate(progressSchema),
  controller.recordProgress,
);
commerceRouter.post(
  '/contracts/:id/deliveries',
  requireAuth,
  validate(deliverySchema),
  controller.createDelivery,
);
commerceRouter.post(
  '/deliveries/:id/revisions',
  requireAuth,
  validate(revisionSchema),
  controller.requestRevision,
);
commerceRouter.post(
  '/contracts/:id/complete',
  requireAuth,
  validate(approvalSchema.nullish()),
  controller.completeContract,
);
