/*
 * openapi는 API 입력과 응답을 문서화한다. 화면에서 쓰는 API 타입도 이 규격에서 만든다.
 * 한 회원이 진행하는 개인 거래를 일반 계약 API와 구분해 설명한다.
 */

import { z } from 'zod';

import { confirmSchema } from '../modules/payments/payment.schema.js';
import {
  actionSchema,
  orderInput,
  practiceResult,
  startSchema,
} from '../modules/practice/practice.schema.js';
import { endpoint } from './registry.js';

/** 개인 거래 시작과 조회, 단계별 동작, 주문 발급과 승인 및 재확인 규격을 등록한다. */
export function registerPractice() {
  const tag = '개인 거래 체험';
  const path = '/practice/{id}';
  const params = z.object({ id: z.string() });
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
    body: confirmSchema,
  });
  endpoint({ ...command, path: path + '/reconcile', summary: '체험 승인 결과 재조회' });
}
