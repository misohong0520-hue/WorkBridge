/*
 * openapi는 API 입력과 응답을 문서화한다. 화면에서 쓰는 API 타입도 이 규격에서 만든다.
 * 공고 초안의 견적부터 양측 계약, 결제, 납품과 후기까지 거래 단계별 요청과 응답을 구분한다.
 */

import { z } from 'zod';

import { estimateOutput } from '../integrations/ai/estimate.schema.js';
import { workItem } from '../integrations/ai/estimate.scope.js';
import { reviewSchema } from '../modules/contract-reviews/review.schema.js';
import {
  amountSchema,
  approvalSchema,
  cancelSchema,
  deliverySchema,
  endSchema,
  idSchema,
  offerSchema,
  progressSchema,
  revisionSchema,
  signSchema,
} from '../modules/contracts/contract.schema.js';
import {
  createEstimateSchema,
  historyQuerySchema,
  storedLines,
} from '../modules/estimates/estimate.schema.js';
import { confirmSchema, orderSchema } from '../modules/payments/payment.schema.js';
import { endpoint, errorBody, timestamp } from './registry.js';

const id = idSchema;
const params = z.object({ id });
const participant = z.object({ id, name: z.string() });
const contractStatus = z.enum([
  'NEGOTIATING',
  'SIGNING',
  'SIGNED',
  'ACTIVE',
  'DELIVERED',
  'REVISION_REQUESTED',
  'REFUNDED',
  'COMPLETED',
  'ENDED',
  'CANCELLED',
]);
const payment = z.object({
  orderId: orderSchema,
  amount: amountSchema,
  status: z.enum([
    'READY',
    'CONFIRMING',
    'HELD',
    'RELEASED',
    'FAILED',
    'UNKNOWN',
    'EXPIRED',
    'REFUND_PENDING',
    'REFUNDED',
  ]),
  provider: z.enum(['MOCK', 'TOSS']),
});
const order = payment.extend({ contractId: id }).meta({ id: 'Order' });
const record = { id, contractId: id, authorId: id, createdAt: timestamp };
const offer = offerSchema
  .extend({
    ...record,
    amount: amountSchema,
    acceptedAt: timestamp.nullable(),
    rejectedAt: timestamp.nullable(),
  })
  .meta({ id: 'Offer' });
const delivery = z
  .object({
    ...record,
    version: z.int(),
    revision: z.object({ reason: z.string(), createdAt: timestamp }).nullable().optional(),
    message: z.string(),
    url: z.string().nullable(),
  })
  .meta({ id: 'Delivery' });
// 작성할 때 생략한 태그도 조회하면 빈 배열이다. 역할을 따로 기록하지 않던 시기의 후기는 대상 역할이 null이다.
const review = reviewSchema
  .extend({
    ...record,
    targetId: id,
    targetRole: z.enum(['CLIENT', 'FREELANCER']).nullable(),
    tags: reviewSchema.shape.tags.unwrap(),
  })
  .meta({ id: 'Review' });
const summary = z
  .object({
    id,
    status: contractStatus,
    amount: amountSchema.nullable(),
    updatedAt: timestamp,
    project: z.object({ title: z.string() }),
    client: participant,
    freelancer: participant,
  })
  .meta({ id: 'ContractSummary' });
const recordFields = z
  .object({
    id,
    projectId: id,
    applicationId: id,
    clientId: id,
    freelancerId: id,
    status: contractStatus,
    version: z.int(),
    amount: amountSchema.nullable(),
    duration: z.int().nullable(),
    terms: z.string().nullable(),
    feeRate: z.int(),
    createdAt: timestamp,
    updatedAt: timestamp,
    completedAt: timestamp.nullable(),
    endedAt: timestamp.nullable(),
    endReason: z.string().nullable(),
  })
  .meta({ id: 'ContractRecord' });
const detail = z
  .object({
    ...recordFields.shape,
    client: participant,
    freelancer: participant,
    project: z.object({ title: z.string(), description: z.string() }),
    application: z.object({ amount: amountSchema, duration: z.int(), message: z.string() }),
    offers: offer.array(),
    signatures: z.array(
      z.object({ signerId: id, name: z.string(), signedAt: timestamp, version: z.int() }),
    ),
    progress: z.array(z.object({ ...record, percent: z.int(), note: z.string() })),
    deliveries: delivery.array(),
    // 계약 상세에서만 최신 결제의 대조 필요 여부를 제공한다. 주문 생성과 승인 응답은 그대로 유지한다.
    payments: payment.extend({ needsCheck: z.boolean() }).array(),
    settlement: z
      .object({
        amount: amountSchema,
        feeRate: z.int(),
        feeAmount: z.int(),
        netAmount: z.int(),
        createdAt: timestamp,
      })
      .nullable(),
    reviews: review.array(),
  })
  .meta({ id: 'Contract' });
const contract = { tag: '계약', params, method: 'post' } as const;

/** 문서 생성 시 거래 관련 세부 경로를 하나의 레지스트리에 모으는 진입점이다. */
export function registerCommerce() {
  registerProgress();
  registerEstimates();
  registerContractChanges();
  registerContractDocuments();
  registerOffersAndSignatures();
  registerDeliveryAndReviews();
  registerPayments();
}

/** 계약별 작업 진행 기록을 조회하거나 남기는 요청과 특정 납품본의 수정 요청을 구분한다. */
function registerProgress() {
  const progress = progressSchema.extend(record);
  endpoint({
    method: 'post',
    params,
    tag: '납품',
    path: '/contracts/{id}/progress',
    body: progressSchema,
    summary: '진행률 기록',
    success: 201,
    result: progress,
  });
  endpoint({
    method: 'get',
    params,
    tag: '납품',
    path: '/contracts/{id}/progress',
    summary: '진행 이력',
    result: progress.array(),
  });
  endpoint({
    method: 'post',
    params,
    tag: '납품',
    path: '/deliveries/{id}/revisions',
    summary: '최신본 수정 요청',
    body: revisionSchema,
    success: 201,
    result: revisionSchema.extend({ deliveryId: id, createdAt: timestamp }),
  });
}

/** 공고 소유자의 견적 미리보기, 생성, 이력 조회와 같은 초안 버전에 대한 적용 규격을 등록한다. */
function registerEstimates() {
  const base = { tag: '견적', params };
  const summary = z
    .object({
      id,
      projectId: id,
      projectVersion: z.int(),
      source: z.string(),
      total: amountSchema,
      createdAt: timestamp,
      appliedAt: timestamp.nullable(),
    })
    .meta({ id: 'EstimateSummary' });
  const estimate = summary
    .extend({ source: z.literal('CODEX'), items: estimateOutput.shape.items })
    .meta({ id: 'Estimate' });
  endpoint({
    ...base,
    method: 'get',
    path: '/projects/{id}/estimate-scope',
    summary: '작업과 확인이 필요한 수량 조회',
    result: z
      .object({
        version: z.int(),
        work: workItem.array(),
        quantityRequired: z.string().array(),
        defaulted: z.string().array(),
        truncated: z.boolean(),
      })
      .meta({ id: 'EstimateScope' }),
  });
  endpoint({
    ...base,
    method: 'post',
    path: '/projects/{id}/estimates',
    summary: '초안의 단가 분석',
    description:
      '본인 초안만 허용합니다. 작업 목록을 생략하면 미리보기 범위를 사용합니다. 수량 확인이 필요하면 422, 버전 충돌은 409, 분석 결과 불일치는 502입니다.',
    body: createEstimateSchema,
    success: 201,
    result: estimate,
    responses: {
      200: {
        description: '24시간 내 같은 버전과 동일한 분석 결과 재사용',
        content: { 'application/json': { schema: estimate } },
      },
    },
  });
  endpoint({
    ...base,
    method: 'get',
    path: '/projects/{id}/estimates',
    summary: '본인 공고의 견적 이력 최신순 10건',
    query: historyQuerySchema,
    result: z
      .object({ estimates: summary.array(), nextCursor: id.nullable() })
      .meta({ id: 'EstimateHistory' }),
  });
  endpoint({
    ...base,
    method: 'get',
    path: '/estimates/{id}',
    summary: '본인 공고의 견적 상세와 과거 분석 항목',
    result: summary.extend({ items: storedLines }).meta({ id: 'SavedEstimate' }),
  });
  endpoint({
    ...base,
    method: 'post',
    path: '/estimates/{id}/apply',
    summary: '본인 초안의 같은 버전에 견적 반영',
    result: z.object({ budget: amountSchema, version: z.int() }),
  });
}

/** 한 제안의 거절, 협상 전체의 종료, 공고 취소를 별도 요청으로 구분한다. */
function registerContractChanges() {
  endpoint({
    ...contract,
    path: '/offers/{id}/reject',
    summary: '최신 제안 거절 후 협상 유지',
    result: offer,
  });
  endpoint({
    ...contract,
    path: '/contracts/{id}/end-negotiation',
    summary: '서명 전 협상 종료와 재모집 또는 마감',
    body: endSchema,
    result: recordFields,
  });
  endpoint({
    ...contract,
    path: '/projects/{id}/cancel',
    summary: '소유자가 체결 전 프로젝트 취소',
    body: cancelSchema,
    result: z.object({ id, status: z.literal('CANCELLED') }),
  });
}

/** 계약 목록과 상세의 JSON 응답 및 체결본 PDF를 내려받는 응답 형식을 등록한다. */
function registerContractDocuments() {
  endpoint({
    ...contract,
    method: 'get',
    path: '/contracts/{id}/pdf',
    summary: '양측이 서명한 계약서 PDF 다운로드',
    description: '당사자만 현재 버전의 체결본을 내려받을 수 있습니다. 서명 시각은 한국 시각입니다.',
    responses: {
      200: {
        description:
          '현재 버전의 양측 이름과 서명 시각, 선택한 자필 서명 이미지와 원본 SHA-256을 포함한 PDF. 이전 그림이 손상된 경우 표시 불가 안내를 포함합니다.',
        headers: {
          'Cache-Control': { schema: { type: 'string', example: 'private, no-store' } },
          'Content-Disposition': {
            schema: { type: 'string', example: 'attachment; filename=WorkBridge-contract.pdf' },
          },
        },
        content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
      },
      404: {
        description: '계약이 없거나 요청자가 계약 당사자가 아닙니다.',
        content: { 'application/json': { schema: errorBody } },
      },
      409: {
        description: '현재 버전의 계약 문안이나 서명이 누락됐거나 계약이 체결되지 않았습니다.',
        content: { 'application/json': { schema: errorBody } },
      },
    },
  });
  endpoint({
    tag: '계약',
    method: 'get',
    path: '/contracts',
    summary: '내 계약 목록',
    result: summary.array(),
  });
  endpoint({
    ...contract,
    method: 'get',
    path: '/contracts/{id}',
    summary: '당사자 계약 상세',
    description:
      '현재 버전의 서명자 ID, 이름, 서명 시각과 버전만 서명 목록에 담습니다. 자필 그림은 보내지 않습니다.',
    result: detail,
  });
}

/** 조건 제안과 수락, 확정한 계약 버전에 대한 전자서명에 필요한 입력을 정의한다. */
function registerOffersAndSignatures() {
  endpoint({
    ...contract,
    path: '/contracts/{id}/offers',
    summary: '조건 제안',
    body: offerSchema,
    success: 201,
    result: offer,
  });
  endpoint({
    ...contract,
    path: '/offers/{id}/accept',
    summary: '상대의 최신 제안 수락',
    result: recordFields,
  });
  endpoint({
    ...contract,
    path: '/contracts/{id}/signatures',
    summary: '최신 계약 문안에 서명',
    description:
      '이름과 동의가 필요합니다. 선택한 자필 서명은 최대 70,000자의 Base64 PNG 데이터 URL입니다. 손상된 이미지나 200만 픽셀 초과는 400, 중복 서명과 버전 충돌은 409입니다.',
    body: signSchema,
    result: recordFields,
    responses: {
      400: {
        description: '입력값이나 자필 서명 이미지가 올바르지 않습니다.',
        content: { 'application/json': { schema: errorBody } },
      },
      409: {
        description: '이미 서명했거나 계약 버전, 상태 또는 금액이 서명 조건에 맞지 않습니다.',
        content: { 'application/json': { schema: errorBody } },
      },
    },
  });
}

/** 작업물 제출과 검수 완료, 상대방에 대한 후기 등록을 계약 경로에 연결한다. */
function registerDeliveryAndReviews() {
  endpoint({
    ...contract,
    path: '/contracts/{id}/deliveries',
    summary: '프리랜서 납품',
    body: deliverySchema,
    success: 201,
    result: delivery,
  });
  endpoint({
    ...contract,
    path: '/contracts/{id}/complete',
    body: approvalSchema,
    bodyOptional: true,
    summary: '의뢰인 검수 승인과 모의 정산',
    description:
      '버전을 생략하면 1로 처리합니다. 검수 중 최신 납품본과 다른 버전은 409입니다. 이미 완료한 의뢰인의 재요청에는 이전 버전이어도 중복 정산 없이 기존 완료 계약을 200으로 반환합니다.',
    result: recordFields,
  });
  endpoint({
    ...contract,
    tag: '리뷰',
    path: '/contracts/{id}/reviews',
    summary: '완료 계약의 상대방 평가',
    description:
      '대상과 대상 역할은 계약에서 정합니다. 작성자는 한 번만 등록할 수 있으며 태그를 생략하면 빈 배열을 반환합니다.',
    body: reviewSchema,
    success: 201,
    result: review,
  });
}

/** 주문 생성과 결과 조회, 결제 승인과 상태 재확인을 구별해 문서화한다. 환불은 ledger에서 확인한다. */
function registerPayments() {
  const payments = { tag: '테스트 결제', result: order };
  const orderParams = z.object({ orderId: orderSchema });
  endpoint({
    ...payments,
    method: 'post',
    path: '/contracts/{id}/orders',
    params,
    summary: '의뢰인 테스트 주문 발급',
  });
  endpoint({
    ...payments,
    method: 'get',
    path: '/payments/{orderId}',
    params: orderParams,
    summary: '내 주문 상태 조회',
  });
  endpoint({
    ...payments,
    method: 'post',
    path: '/payments/confirm',
    summary: '테스트 결제 승인',
    body: confirmSchema,
  });
  endpoint({
    ...payments,
    method: 'post',
    path: '/payments/{orderId}/reconcile',
    params: orderParams,
    summary: '미확정 주문 대조 및 복구',
  });
}
