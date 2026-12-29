/*
 * modules/payments 폴더는 계약 대금의 주문·승인과 환불을 처리하고 지출·수익·정산 내역을 제공한다.
 * 이 파일은 주문 번호에 허용하는 문자와 길이를 정하고, 승인 요청에 주문 번호·금액·결제 키 세 필드만 허용한다.
 */

import { z } from 'zod';

import { amountSchema } from '../contracts/contract.schema.js';

export const orderSchema = z.string().regex(/^[A-Za-z0-9_-]{6,64}$/);
export const confirmSchema = z.strictObject({
  orderId: orderSchema,
  amount: amountSchema,
  paymentKey: z.string().trim().min(1).max(200),
});
