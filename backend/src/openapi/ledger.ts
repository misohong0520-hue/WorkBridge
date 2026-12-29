/*
 * openapi는 API 입력과 응답을 문서화한다. 화면에서 쓰는 API 타입도 이 규격에서 만든다.
 * 지출과 수익, 관리자 정산 대조 및 토스 결제 이벤트를 다루는 API 규격을 정의한다.
 */

import { z } from 'zod';

import { PaymentProvider, PaymentStatus } from '../generated/prisma/enums.js';
import { idSchema } from '../modules/contracts/contract.schema.js';
import { ledgerQuery, reasonSchema, tossEvent } from '../modules/payments/ledger.schema.js';
import { orderSchema } from '../modules/payments/payment.schema.js';
import { endpoint, timestamp } from './registry.js';

const total = z.int();
const summary = z.object({
  approvedAmount: total,
  refundedAmount: total,
  spentAmount: total,
  heldAmount: total,
  grossAmount: total,
  feeAmount: total,
  netAmount: total,
});
const refund = z.object({
  id: idSchema,
  status: z.string(),
  amount: total,
  createdAt: timestamp,
  processedAt: timestamp.nullable(),
});
const settlement = z.object({
  amount: total,
  feeRate: total,
  feeAmount: total,
  netAmount: total,
  createdAt: timestamp,
});
const item = z.object({
  orderId: orderSchema,
  contractId: idSchema,
  title: z.string(),
  contractAmount: total.nullable(),
  lastCheck: z.object({ result: z.string(), createdAt: timestamp }).nullable(),
  createdAt: timestamp,
  heldAt: timestamp.nullable(),
  amount: total,
  status: z.enum(PaymentStatus),
  provider: z.enum(PaymentProvider),
  feeRate: total,
  refund: refund.nullable(),
  settlement: settlement.nullable(),
  mismatch: z.boolean(),
  canRequestRefund: z.boolean(),
  canProcessRefund: z.boolean(),
  retryAt: timestamp.nullable(),
  checkReason: z.string().nullable(),
  audit: z.array(z.object({ action: z.string(), createdAt: timestamp })),
});
const ledger = z.object({ summary, items: z.array(item) }).meta({ id: 'TradeLedger' });
const params = z.object({ orderId: orderSchema });
const result = z.object({ status: z.string() });
const tag = '거래 내역과 테스트 환불';

/** 관점별 거래 내역을 공통 응답에 연결하고 환불 신청, 관리자 처리, 상태 대조와 웹훅 수신 형식을 등록한다. */
export function registerLedger() {
  const lists = [
    ['/me/payments', '본인 승인액과 환불액, 순지출 내역'],
    ['/me/earnings', '본인 대금 보관 및 모의 정산 내역'],
    ['/admin/settlements', '정산·환불 담당자용 주문 대조 및 처리 이력'],
  ];
  for (const [path, summary] of lists)
    endpoint({ method: 'get', tag, path, summary, query: ledgerQuery, result: ledger });
  endpoint({
    method: 'post',
    tag,
    path: '/payments/{orderId}/refunds',
    summary: '의뢰인의 보관 중인 테스트 결제 전액 환불 요청',
    body: reasonSchema,
    params,
    result,
    success: 201,
  });
  endpoint({
    method: 'post',
    tag,
    path: '/admin/refunds/{id}/process',
    summary: '다른 담당자가 테스트 주문 전액 취소, 재시도 전 토스 상태 확인',
    params: z.object({ id: idSchema }),
    result,
  });
  endpoint({
    method: 'post',
    tag,
    path: '/admin/settlements/{orderId}/reconcile',
    summary: '정산 담당자가 토스에 주문 재조회 및 감사 기록',
    params,
    body: reasonSchema,
    result,
  });
  endpoint({
    method: 'post',
    tag,
    path: '/webhooks/toss',
    summary: '저장된 주문·결제 키가 일치하는 이벤트를 토스에서 재조회',
    public: true,
    body: tossEvent,
    result: z.object({ received: z.literal(true) }),
  });
}
