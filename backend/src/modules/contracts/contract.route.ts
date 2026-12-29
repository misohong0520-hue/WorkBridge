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
import { contractPdf } from './contract.pdf.js';
import { cancelSchema, endSchema, idSchema } from './contract.schema.js';
import { deliverySchema, offerSchema, signSchema } from './contract.schema.js';
import { progressSchema, revisionSchema } from './contract.schema.js';
import { rejectOffer } from './contract.service.js';
import { cancelProject, endNegotiation } from './negotiation.service.js';
import { listProgress, recordProgress, requestRevision } from './progress.service.js';

export const commerceRouter = Router();
// 계약 ID로 당사자의 진행 기록을 조회한다. 아래 등록 경로에서는 진행률과 메모도 검사한다.
commerceRouter.get('/contracts/:id/progress', requireAuth, async (req, res) => {
  res.json(await listProgress(req.user.id, idSchema.parse(req.params.id)));
});
commerceRouter.post(
  '/contracts/:id/progress',
  requireAuth,
  validate(progressSchema),
  async (req, res) => {
    res.status(201).json(await recordProgress(req.user.id, idSchema.parse(req.params.id), req.body));
  },
);
// 수정 사유를 특정 버전에 남기기 위해 이 경로에서는 납품본 ID를 받는다.
commerceRouter.post(
  '/deliveries/:id/revisions',
  requireAuth,
  validate(revisionSchema),
  async (req, res) => {
    res
      .status(201)
      .json(await requestRevision(req.user.id, idSchema.parse(req.params.id), req.body.reason));
  },
);
commerceRouter.use(chatRouter);
// 제안 하나를 거절해도 다시 제안할 수 있다. 이 경로의 ID는 해당 제안을 가리킨다.
commerceRouter.post('/offers/:id/reject', requireAuth, async (req, res) => {
  res.json(await rejectOffer(req.user.id, idSchema.parse(req.params.id)));
});
// 협상 전체를 끝낼 때는 계약 ID와 확인한 버전, 종료 사유를 받아 기한 안에 재모집할 수 있는지 판단한다.
commerceRouter.post(
  '/contracts/:id/end-negotiation',
  requireAuth,
  validate(endSchema),
  async (req, res) => {
    res.json(await endNegotiation(req.user.id, idSchema.parse(req.params.id), req.body));
  },
);
// 의뢰인이 공고 자체를 취소하면 진행 중인 협상도 함께 종료할 수 있다.
commerceRouter.post('/projects/:id/cancel', requireAuth, validate(cancelSchema), async (req, res) => {
  res.json(await cancelProject(req.user.id, idSchema.parse(req.params.id), req.body));
});
// 서명 기록이 담긴 PDF는 캐시 저장을 막고 브라우저에서 파일로 내려받게 한다.
commerceRouter.get('/contracts/:id/pdf', requireAuth, async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const body = await contractPdf(req.user.id, id);
  res
    .set('Cache-Control', 'private, no-store')
    .attachment('WorkBridge-contract.pdf')
    .type('application/pdf')
    .send(body);
});
commerceRouter.use(estimateRouter, paymentRouter, reviewRouter);
commerceRouter.get('/contracts', requireAuth, controller.getContracts);
commerceRouter.get('/contracts/:id', requireAuth, controller.getContract);
commerceRouter.post('/contracts/:id/offers', requireAuth, validate(offerSchema), controller.createOffer);
commerceRouter.post('/offers/:id/accept', requireAuth, controller.acceptOffer);
commerceRouter.post(
  '/contracts/:id/signatures',
  requireAuth,
  validate(signSchema),
  controller.signContract,
);
commerceRouter.post(
  '/contracts/:id/deliveries',
  requireAuth,
  validate(deliverySchema),
  controller.createDelivery,
);
commerceRouter.post('/contracts/:id/complete', requireAuth, controller.completeContract);
