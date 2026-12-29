/*
 * modules/payments 폴더는 계약 대금의 주문·승인과 환불을 처리하고 지출·수익·정산 내역을 제공한다.
 * 이 파일은 주문 생성·조회와 승인·재조회 경로에 인증을 연결한다. 내역·환불·웹훅은 별도 라우터에 맡긴다.
 */

import { Router } from 'express';

import { requireAuth } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { ledgerRouter } from './ledger.route.js';
import * as controller from './payment.controller.js';
import { confirmSchema } from './payment.schema.js';

export const paymentRouter = Router();
paymentRouter.use(ledgerRouter);
paymentRouter.post('/contracts/:id/orders', requireAuth, controller.postOrder);
paymentRouter.get('/payments/:orderId', requireAuth, controller.getPayment);
// confirm은 최초 승인에, reconcile은 승인 응답을 놓쳤을 때 기존 결과를 다시 조회하는 데 쓴다.
paymentRouter.post('/payments/confirm', requireAuth, validate(confirmSchema), controller.postConfirm);
paymentRouter.post('/payments/:orderId/reconcile', requireAuth, controller.postReconcile);
