/*
 * features/payments/components 폴더는 의뢰인의 결제 시작과 결제창 복귀, 승인 상태 확인 화면을 구성한다.
 * 이 파일은 계약과 거래 내역에서 함께 쓸 주문 상태별 한글 문구를 정의한다.
 */

import type { PaymentStatus } from '@/features/contracts/contract.types';

export const labels: Record<PaymentStatus, string> = {
  REFUND_PENDING: '환불 처리 중',
  REFUNDED: '환불 완료',
  READY: '주문 준비 완료',
  CONFIRMING: '승인 확인 중',
  HELD: '결제 승인',
  RELEASED: '정산 완료',
  FAILED: '결제 실패',
  UNKNOWN: '결제 상태 확인 필요',
  EXPIRED: '주문 만료',
};

/** 주문 준비부터 환불 완료까지 결제 상태 코드에 대응하는 이름을 배지에 표시한다. */
export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return (
    <span className="inline-flex rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-800">
      {labels[status]}
    </span>
  );
}
