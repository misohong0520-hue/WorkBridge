/*
 * modules/payments 폴더는 계약 대금의 주문·승인과 환불을 처리하고 지출·수익·정산 내역을 제공한다.
 * 이 파일은 내역 조회에 쓸 계약·상태·기간 조건과 처리 사유를 검사하고, 토스 결제 상태 변경 알림에서 조회에 필요한 값만 읽는다.
 */

import { z } from 'zod';

import { PaymentStatus } from '../../generated/prisma/enums.js';
import { idSchema } from '../contracts/contract.schema.js';
import { confirmSchema, orderSchema } from './payment.schema.js';

// 허용한 거래 필터만 받는다. 화면에서 빈 항목은 제외해 조건 없이도 전체 기간을 조회할 수 있다.
export const ledgerQuery = z
  .strictObject({
    contractId: idSchema.optional(),
    status: z.enum(PaymentStatus).optional(),
    mismatch: z.literal('1').optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  // 두 날짜가 모두 있을 때만 순서를 검사해 시작일이나 종료일 한쪽만 지정한 조회도 허용한다.
  .refine(({ from, to }) => !from || !to || from <= to, '시작일을 종료일보다 늦게 설정할 수 없습니다.');
export type LedgerQuery = z.infer<typeof ledgerQuery>;
export const reasonSchema = z.strictObject({ reason: z.string().trim().min(2).max(200) });
// 웹훅은 결제사가 서버로 보내는 변경 알림이다. 본문에서 주문을 찾는 값만 받아 결제사에 다시 조회한다.
export const tossEvent = z.object({
  eventType: z.literal('PAYMENT_STATUS_CHANGED'),
  data: z.object({ orderId: orderSchema, paymentKey: confirmSchema.shape.paymentKey }),
});
