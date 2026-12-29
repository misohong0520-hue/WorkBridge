/*
 * app/contracts/orders는 한 회원이 진행하는 개인 거래의 상세 화면과 결제 복귀 경로를 맡는다.
 * 개인 거래 결제창에서 돌아온 뒤 주문 결과를 확인하는 페이지다.
 */

import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { PracticeCallback } from '@/features/practice-trades/PracticeCallback';

export const metadata = {
  title: '결제 결과 확인',
  robots: { index: false },
  referrer: 'no-referrer' as const,
};

/** 주소에서 개인 거래 ID의 형식을 확인한다. 복귀 주소를 읽을 준비가 될 때까지 Suspense가 로딩 표시를 맡고, 실제 승인 결과는 PracticeCallback에서 확인한다. */
export default async function SuccessPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[\w-]{1,128}$/.test(id)) notFound();
  return (
    <main className="panel mx-auto my-10 max-w-lg space-y-4 p-6">
      <h1 className="text-xl font-bold">결제 결과 확인</h1>
      <Suspense fallback={<LoadingSkeleton />}>
        <PracticeCallback key={id} id={id} />
      </Suspense>
    </main>
  );
}
