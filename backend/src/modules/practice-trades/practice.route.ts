/*
 * modules/practice-trades 폴더는 예시 공고나 프리랜서를 선택해 혼자 진행하는 거래를 회원별로 관리한다.
 * 이 파일은 로그인한 회원의 개인 거래 조회·시작·단계 변경, 계약서 내려받기와 카드 결제 요청을 검증한다.
 */

import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';

import { requireAuth } from '../../middleware/auth.middleware.js';
import { idSchema } from '../contracts/contract.schema.js';
import { confirmSchema } from '../payments/payment.schema.js';
import { confirm, order } from './practice.payment.js';
import { practicePdf } from './practice.pdf.js';
import { actionSchema, orderInput, startSchema } from './practice.schema.js';
import { act, detail, list, start } from './practice.service.js';

export const practiceRouter = Router();
practiceRouter.use(requireAuth);

/** 회원 ID를 기준으로 거래 시작과 주문·승인·재조회 요청을 합산해 1분에 20건으로 제한한다. */
const limit = rateLimit({ limit: 20, windowMs: 60_000, keyGenerator: (req) => req.user.id });
// 세션의 회원 ID로 본인의 개인 거래 목록을 가져온다.
practiceRouter.get('/', async (req, res) => {
  res.json(await list(req.user.id));
});
// 지원과 직접 의뢰 중 선택한 방식에 맞춰 대상과 제안 조건을 검사하고 거래를 연다.
practiceRouter.post('/', limit, async (req, res) => {
  res.json(await start(req.user.id, startSchema.parse(req.body)));
});
// 경로의 거래 ID를 확인하고 회원 본인의 거래 한 건만 반환한다.
practiceRouter.get('/:id', async (req, res) => {
  res.json(await detail(req.user.id, idSchema.parse(req.params.id)));
});
// 거래 제목이나 이름은 파일명에 넣지 않는다. 내려받은 계약서가 공유 캐시에 남지 않도록 저장을 차단한다.
practiceRouter.get('/:id/pdf', async (req, res) => {
  const pdf = await practicePdf(req.user.id, idSchema.parse(req.params.id));
  res
    .set('Cache-Control', 'private, no-store')
    .attachment('WorkBridge-practice-contract.pdf')
    .type('application/pdf')
    .send(pdf);
});
// 요청한 동작에 필요한 입력값과 사용자가 보고 있던 버전을 함께 전달한다.
practiceRouter.post('/:id/actions', async (req, res) => {
  res.json(await act(req.user.id, idSchema.parse(req.params.id), actionSchema.parse(req.body)));
});
// 서명한 거래의 버전을 전달해 결제창을 열 때 쓸 주문 번호와 금액을 받는다.
practiceRouter.post('/:id/order', limit, async (req, res) => {
  res.json(await order(req.user.id, idSchema.parse(req.params.id), orderInput.parse(req.body).version));
});
// 결제창에서 돌아온 주문 번호·금액·결제 키를 검증한 뒤 카드 승인을 요청한다.
practiceRouter.post('/:id/confirm', limit, async (req, res) => {
  res.json(await confirm(req.user.id, idSchema.parse(req.params.id), confirmSchema.parse(req.body)));
});
// 결제 정보 없이 거래 ID만 전달해 서버에 남은 승인 요청의 결과를 다시 확인한다.
practiceRouter.post('/:id/reconcile', limit, async (req, res) => {
  res.json(await confirm(req.user.id, idSchema.parse(req.params.id)));
});
