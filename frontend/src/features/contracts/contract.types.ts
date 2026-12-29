/*
 * features/contracts 폴더는 조건 협상부터 서명, 납품과 검수까지 계약 진행에 필요한 기능을 모은다.
 * 이 파일은 계약과 주문의 API 타입을 가져와 화면에서 쓸 상태 이름과 금액·날짜 변환을 제공한다.
 */

import type { components } from '@/generated/api';

export type Contract = components['schemas']['Contract'];
export type ContractSummary = components['schemas']['ContractSummary'];
export type Order = components['schemas']['Order'];
export type ContractStatus = Contract['status'];
export type PaymentStatus = Order['status'];

export const statusName: Record<ContractStatus, string> = {
  NEGOTIATING: '조건 협의',
  SIGNING: '계약 서명',
  SIGNED: '결제 대기',
  REVISION_REQUESTED: '수정 요청',
  REFUNDED: '환불 종료',
  ACTIVE: '작업 중',
  DELIVERED: '검수 대기',
  COMPLETED: '거래 완료',
  ENDED: '협상 종료',
  CANCELLED: '프로젝트 취소',
};

/** 원 단위 숫자에 한국식 자릿수 구분과 통화 단위를 붙인다. */
export function formatMoney(amount: number) {
  return amount.toLocaleString('ko-KR') + '원';
}

/** 서버가 보낸 시각을 한국 시간대로 변환해 날짜와 시각을 함께 표시한다. */
export function formatDate(time: string) {
  return new Date(time).toLocaleString('ko-KR', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Seoul',
  });
}
