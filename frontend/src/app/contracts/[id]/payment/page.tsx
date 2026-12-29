/*
 * app/contracts는 내 계약 목록에서 개별 계약과 결제로 이어지는 경로를 담당한다.
 * 의뢰인이 서명한 계약의 결제를 시작하는 페이지다.
 */

import { PaymentPage } from '@/features/payments/components/PaymentPage';

/** 경로에서 계약 ID를 꺼내 PaymentPage에 전달한다. 주문 조회와 결제창 실행은 해당 화면에서 맡는다. */
export default async function CheckoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="mx-auto max-w-xl px-5 py-10">
      <PaymentPage id={id} />
    </div>
  );
}
