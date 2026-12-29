/*
 * app/contracts/orders는 한 회원이 진행하는 개인 거래의 상세 화면과 결제 복귀 경로를 맡는다.
 * 개인 거래의 결제를 끝내지 못한 경우 사용자가 돌아갈 안전한 경로를 제공한다.
 */

import Link from 'next/link';
import { notFound } from 'next/navigation';

import { Button } from '@/components/ui/button';
import { practicePath } from '@/features/practice-trades/practice';

export const metadata = {
  title: '결제 중단',
  robots: { index: false },
  referrer: 'no-referrer' as const,
};

/** 거래 ID를 확인해 계약서로 돌아갈 링크를 만든다. 클릭할 때 replace로 실패 화면의 방문 기록을 바꿔 뒤로 가도 이 화면이 다시 열리지 않게 한다. */
export default async function FailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[\w-]{1,128}$/.test(id)) notFound();
  return (
    <main className="panel mx-auto my-10 max-w-lg space-y-4 p-6">
      <h1 className="text-xl font-bold">결제를 완료하지 못했어요</h1>
      <p className="text-slate-700">
        계약은 저장되어 있습니다. 계약 화면에서 결제 상태를 확인하고 다시 시도하세요.
      </p>
      <Button asChild>
        <Link replace href={practicePath(id)}>
          계약서로 돌아가기
        </Link>
      </Button>
    </main>
  );
}
