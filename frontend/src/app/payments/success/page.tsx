/*
 * app/payments는 계약 결제창에서 성공 또는 실패 주소로 돌아온 사용자를 안내한다.
 * 결제창이 성공 주소로 이동했을 때 주문과 승인 여부를 확인하는 페이지다.
 */

import { Suspense } from 'react';

import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { PaymentCallback } from '@/features/payments/components/PaymentCallback';

/** 복귀 정보를 읽는 PaymentCallback을 표시한다. 주소에 도착했다는 이유만으로 결제 완료를 표시하지 않는다. */
export default function SuccessPage() {
  return (
    <section className="panel mx-auto my-12 max-w-lg space-y-5 p-7">
      <h1 className="text-2xl font-bold">결제 결과 확인</h1>
      <Suspense fallback={<LoadingSkeleton />}>
        <PaymentCallback />
      </Suspense>
    </section>
  );
}
