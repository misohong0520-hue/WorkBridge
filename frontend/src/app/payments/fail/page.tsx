/*
 * app/payments는 계약 결제창에서 성공 또는 실패 주소로 돌아온 사용자를 안내한다.
 * 승인 실패와 사용자가 창을 닫은 경우를 구분해 다시 시도할 위치를 안내한다.
 */

import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { isPaymentCanceled } from '@/features/payments/toss';

type FailureParams = { code?: string | string[]; contractId?: string | string[] };

/** 계약 ID가 올바른 단일 문자열일 때만 결제 화면으로 연결한다. 그 외에는 내 계약 목록에서 확인하게 한다. */
export default async function FailurePage({ searchParams }: { searchParams: Promise<FailureParams> }) {
  const { code, contractId } = await searchParams;
  // 같은 이름의 검색 조건이 두 번 오면 배열이 된다. 잘못된 계약으로 이동하지 않도록 번호가 하나일 때만 재시도를 안내한다.
  const canRetry = typeof contractId === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(contractId);
  return (
    <section className="panel mx-auto my-12 max-w-lg space-y-5 p-7">
      <h1 className="text-2xl font-bold">
        {isPaymentCanceled(code) ? '결제를 취소했습니다' : '결제를 마치지 못했어요'}
      </h1>
      <p>계약의 주문 상태를 확인한 후 다시 시도해 주세요.</p>
      <Button asChild>
        <Link href={canRetry ? '/contracts/' + contractId + '/payment' : '/contracts'}>
          {canRetry ? '결제 화면으로 돌아가기' : '내 계약 확인'}
        </Link>
      </Button>
    </section>
  );
}
