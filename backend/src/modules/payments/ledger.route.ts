/*
 * modules/payments 폴더는 계약 대금의 주문·승인과 환불을 처리하고 지출·수익·정산 내역을 제공한다.
 * 이 파일은 거래 내역 조회, 환불 신청·처리, 관리자 재조회와 토스 웹훅에 각 경로별 인증과 입력 검사를 연결한다.
 */

import { type RequestHandler, Router } from 'express';
import { rateLimit } from 'express-rate-limit';

import { requireAdmin } from '../../middleware/admin.middleware.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { idSchema } from '../contracts/contract.schema.js';
import { ledgerQuery, reasonSchema, tossEvent } from './ledger.schema.js';
import { ledger, recheck } from './ledger.service.js';
import { orderSchema } from './payment.schema.js';
import { syncToss } from './payment-sync.service.js';
import { processRefund } from './refund.process.js';
import { requestRefund } from './refund.service.js';

export const ledgerRouter = Router();

/** 역할별 내역 조회 함수를 만든다. 역할은 경로에서 정하고, 회원 ID는 로그인 정보에서 가져와 검증한 검색 조건과 함께 전달한다. */
function show(view: 'CLIENT' | 'FREELANCER' | 'ADMIN'): RequestHandler {
  // show('CLIENT')처럼 경로를 등록할 때 조회 범위를 정해 둔다. 반환한 함수가 실행될 때마다 해당 요청의 세션과 검색 조건을 읽는다.
  return async (req, res) => {
    res.json(await ledger(req.user.id, view, ledgerQuery.parse(req.query)));
  };
}
ledgerRouter.get('/me/payments', requireAuth, show('CLIENT'));
ledgerRouter.get('/me/earnings', requireAuth, show('FREELANCER'));
ledgerRouter.get(
  '/admin/settlements',
  requireAuth,
  requireAdmin('SETTLEMENTS', 'REFUNDS'),
  show('ADMIN'),
);
// 의뢰인이 주문 번호와 사유를 제출하면 전액 환불 요청을 접수하고 접수 상태를 돌려준다.
ledgerRouter.post('/payments/:orderId/refunds', requireAuth, async (req, res) => {
  const { reason } = reasonSchema.parse(req.body);
  res.status(201).json(await requestRefund(req.user.id, orderSchema.parse(req.params.orderId), reason));
});
// 환불 권한을 가진 담당자만 접수된 환불 ID를 지정해 처리를 요청할 수 있다.
ledgerRouter.post(
  '/admin/refunds/:id/process',
  requireAuth,
  requireAdmin('REFUNDS'),
  async (req, res) => {
    res.json(await processRefund(req.user.id, idSchema.parse(req.params.id)));
  },
);
// 정산 담당자는 다시 조회할 주문 번호와 감사 기록에 남길 사유를 함께 전달한다.
ledgerRouter.post(
  '/admin/settlements/:orderId/reconcile',
  requireAuth,
  requireAdmin('SETTLEMENTS'),
  async (req, res) => {
    const { reason } = reasonSchema.parse(req.body);
    res.json(await recheck(req.user.id, orderSchema.parse(req.params.orderId), reason));
  },
);
// 웹훅에서는 주문 번호와 결제 키만 꺼낸다. 서비스가 토스에 직접 상태를 조회한 뒤 수신 확인을 보낸다.
ledgerRouter.post('/webhooks/toss', rateLimit({ limit: 90, windowMs: 60_000 }), async (req, res) => {
  const { data } = tossEvent.parse(req.body);
  await syncToss(data.orderId, data.paymentKey);
  res.json({ received: true });
});
