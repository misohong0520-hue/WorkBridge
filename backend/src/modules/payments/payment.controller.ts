/*
 * modules/payments 폴더는 계약 대금의 주문·승인과 환불을 처리하고 지출·수익·정산 내역을 제공한다.
 * 이 파일은 세션에서 의뢰인 ID를 읽고 주문 생성·조회, 결제 승인과 재조회 결과를 JSON으로 보낸다.
 */

import type { Request, Response } from 'express';

import { idSchema } from '../contracts/contract.schema.js';
import { createOrder, getOrder, publicOrder } from './order.service.js';
import { orderSchema } from './payment.schema.js';
import { confirmPayment, reconcileOrder } from './payment.service.js';

/** 경로에서 계약 ID를 검증한 뒤 결제창에 필요한 주문 정보를 요청한다. */
export async function postOrder(req: Request, res: Response) {
  res.json(await createOrder(req.user!.id, idSchema.parse(req.params.id)));
}

/** 주문 번호로 의뢰인 본인의 주문을 조회하고 화면에 제공할 필드만 골라 응답한다. */
export async function getPayment(req: Request, res: Response) {
  const order = await getOrder(req.user!.id, orderSchema.parse(req.params.orderId));
  res.json(publicOrder(order));
}

/** 결제창에서 돌아온 주문 번호·결제 키·금액을 세션의 회원 ID와 함께 승인 서비스로 넘긴다. */
export async function postConfirm(req: Request, res: Response) {
  res.json(await confirmPayment(req.user!.id, req.body));
}

/** 경로의 주문 번호를 검사하고 이전 승인 요청의 결과를 다시 확인해 현재 주문 상태를 반환한다. */
export async function postReconcile(req: Request, res: Response) {
  res.json(await reconcileOrder(req.user!.id, orderSchema.parse(req.params.orderId)));
}
