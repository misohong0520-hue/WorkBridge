/*
 * features/payments 폴더는 계약별 결제 요청과 승인 확인, 환불과 정산 내역 조회를 담당한다.
 * 이 파일은 서버의 주문 생성·승인·재조회 요청과 결제 수단별 실행 절차를 연결한다.
 */

import type { Order } from '@/features/contracts/contract.types';
import { api } from '@/lib/api';

import { isTossTestKey, openTossCard } from './toss';

type Confirmation = { orderId: string; paymentKey: string; amount: number };

/** 계약 ID만 보내 주문 생성을 요청한다. 결제할 금액과 주문 번호는 서버 응답에서 받는다. */
export function createOrder(id: string) {
  return api<Order>('/contracts/' + encodeURIComponent(id) + '/orders', { method: 'POST' });
}

/** 결제창에서 돌아온 주문 번호, 결제 키, 금액을 서버로 보내 검증과 승인을 요청한다. */
export function confirmPayment(input: Confirmation) {
  return api<Order>('/payments/confirm', { method: 'POST', body: JSON.stringify(input) });
}

/** 승인 결과가 불확실할 때 기존 주문 번호를 사용해 서버가 결제 상태를 다시 대조하도록 한다. */
export function reconcileOrder(orderId: string) {
  return api<Order>('/payments/' + encodeURIComponent(orderId) + '/reconcile', { method: 'POST' });
}

/**
 * 준비된 주문만 처리한다. 모의 주문은 서버에 바로 확인을 요청하고 토스 주문은 테스트 키를 확인한 뒤 카드 창을 연다.
 * 토스 창을 열고 돌려주는 주문은 승인 전 정보이므로 복귀 화면에서 서버 확인을 거쳐야 한다.
 */
export async function requestPayment(order: Order, projectTitle: string, key?: string) {
  const { amount, orderId } = order;
  if (order.status !== 'READY') return order;
  // 모의 주문과 토스 키가 함께 있으면 설정이 어긋난 상태다. 아래 검사에서 중단해 잘못된 경로로 승인하지 않는다.
  if (order.provider === 'MOCK' && !key)
    return confirmPayment({ amount, orderId, paymentKey: 'mock_' + orderId });
  if (order.provider !== 'TOSS' || !isTossTestKey(key))
    throw new Error('결제 설정이 변경되었습니다. 페이지를 새로고침해 주세요.');

  const query = new URLSearchParams({ contractId: order.contractId });
  await openTossCard(key, order, {
    orderName: projectTitle,
    successPath: '/payments/success',
    failPath: '/payments/fail?' + query,
  });
  return order;
}
