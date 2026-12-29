/*
 * integrations/toss는 토스페이먼츠와 주고받는 요청 형식과 응답 해석을 담당한다.
 * 주문과 응답을 대조할 때 사용할 결제 식별자, 승인 금액, 통화, 상태와 잔액의 형식을 정의한다.
 */

import { z } from 'zod';

// 응답 형식만 확인한다. 실제로 주문 번호와 금액이 저장한 계약과 일치하는지는 결제 서비스가 주문을 읽은 뒤 판단한다.
export const tossResponse = z.object({
  paymentKey: z.string().min(1),
  orderId: z.string().min(1),
  totalAmount: z.number().int().positive(),
  currency: z.string().min(1),
  status: z.string(),
  // totalAmount는 원래 결제 총액이고 balanceAmount는 취소 후 남은 금액이다. 잔액이 생략된 응답과 0원은 구별한다.
  balanceAmount: z.int().nonnegative().optional(),
  lastTransactionKey: z.string().nullable().optional(),
});

export type TossResponse = z.infer<typeof tossResponse>;
export type PaymentRequest = { orderId: string; paymentKey: string; amount: number };
