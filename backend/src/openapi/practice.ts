/*
 * openapi는 API 입력과 응답을 문서화한다. 화면에서 쓰는 API 타입도 이 규격에서 만든다.
 * 한 회원이 진행하는 개인 거래의 단계와 계약서 PDF, 카드 승인·재조회·실패 시 응답을 설명한다.
 */

import { z } from 'zod';

import { idSchema } from '../modules/contracts/contract.schema.js';
import { confirmSchema } from '../modules/payments/payment.schema.js';
import {
  actionSchema,
  orderInput,
  practiceResult,
  startSchema,
} from '../modules/practice-trades/practice.schema.js';
import { endpoint, errorBody } from './registry.js';

// 승인과 재조회 모두 현재 주문에 대한 결과만 돌려준다. 결제 실패와 주문 변경은 화면에서 다르게 안내한다.
const paymentResponses = {
  409: {
    description:
      'PAYMENT_DECLINED는 실패 확정 후 새 버전으로 재시도할 수 있습니다. STAGE_CHANGED는 주문이 달라져 최신 거래를 확인해야 합니다. 만료 또는 확인할 주문이 없는 경우도 409입니다.',
    content: { 'application/json': { schema: errorBody } },
  },
};

/** 개인 거래 시작과 조회, PDF 다운로드, 단계별 동작, 주문 발급과 승인 및 재확인 규격을 등록한다. */
export function registerPractice() {
  const tag = '개인 거래 체험';
  const path = '/practice/{id}';
  const params = z.object({ id: idSchema });
  const trade = { tag, params, result: practiceResult };
  const command = { ...trade, method: 'post' as const };
  endpoint({
    method: 'get',
    path: '/practice',
    tag,
    summary: '내 체험 내역',
    result: practiceResult.array(),
  });
  endpoint({
    method: 'post',
    path: '/practice',
    tag,
    summary: '시연 공고 지원 또는 직접 의뢰 체험 시작·이어하기',
    body: startSchema,
    result: practiceResult,
  });
  endpoint({ ...trade, method: 'get', path, summary: '내 체험 거래 상세' });
  endpoint({
    method: 'get',
    tag,
    params,
    path: path + '/pdf',
    summary: '서명한 내 개인 거래 계약서 PDF 다운로드',
    description: '서명 후 결제 전부터 후기 작성 이후까지 본인만 내려받을 수 있습니다.',
    responses: {
      200: {
        description: '거래 조건과 역할, 본인의 서명자 이름, 예시 상대의 자동 서명을 표시한 PDF',
        headers: {
          'Cache-Control': { schema: { type: 'string', example: 'private, no-store' } },
          'Content-Disposition': {
            schema: { type: 'string', example: 'attachment; filename=WorkBridge-practice-contract.pdf' },
          },
        },
        content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
      },
      404: {
        description: '거래가 없거나 본인의 거래가 아닙니다.',
        content: { 'application/json': { schema: errorBody } },
      },
      409: {
        description: '아직 서명하지 않았거나 서명자 이름이 없습니다.',
        content: { 'application/json': { schema: errorBody } },
      },
    },
  });
  endpoint({
    ...command,
    path: path + '/actions',
    summary: '모의 서명·결제·납품·검수·후기',
    body: actionSchema,
  });
  endpoint({
    ...command,
    path: path + '/order',
    summary: '체험 전용 토스 테스트 주문',
    body: orderInput,
    result: z.object({ orderId: z.string(), amount: z.int() }),
  });
  endpoint({
    ...command,
    path: path + '/confirm',
    summary: '내 체험 주문 승인 및 금액 검증',
    description:
      '같은 주문·금액·결제 키로 승인 요청이 겹치면 현재 거래를 반환합니다. paymentPending이 true이면 새 결제를 시작하지 않고 reconcile로 확인합니다.',
    body: confirmSchema,
    responses: paymentResponses,
  });
  endpoint({
    ...command,
    path: path + '/reconcile',
    summary: '체험 승인 결과 재조회',
    description: '저장한 주문을 조회합니다. 결과가 불명확하면 paymentPending을 유지합니다.',
    responses: paymentResponses,
  });
}
