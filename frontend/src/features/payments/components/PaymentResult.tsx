'use client';

/*
 * features/payments/components 폴더는 의뢰인의 결제 시작과 결제창 복귀, 승인 상태 확인 화면을 구성한다.
 * 이 파일은 주문의 현재 승인 상태를 보여 주고 결과가 불분명할 때 같은 주문을 다시 조회한다.
 */

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { formatMoney, type Order } from '@/features/contracts/contract.types';

import { reconcileOrder } from '../payment.api';
import { PaymentStatusBadge } from './PaymentStatusBadge';

/** 재조회한 주문을 우선 표시한다. 보관·정산된 건은 승인된 것으로 표시하고 승인 확인 중이거나 상태가 불명인 건에만 재조회 버튼을 연다. */
export function PaymentResult({ order }: { order: Order }) {
  const cache = useQueryClient();
  const check = useMutation({
    mutationFn: reconcileOrder,
    // 재조회로 대금 보관이 뒤늦게 확인된 경우 다음 작업을 이어 갈 수 있도록 계약도 갱신한다.
    onSuccess: () => cache.invalidateQueries({ queryKey: ['contracts'] }),
  });
  const current = check.data ?? order;
  // HELD는 결제 대금을 보관 중인 상태이고 RELEASED는 정산까지 끝난 상태다. 둘 다 카드 결제 자체는 승인된 주문이다.
  const completed = ['HELD', 'RELEASED'].includes(current.status);
  const unknown = ['CONFIRMING', 'UNKNOWN'].includes(current.status);
  return (
    <div className="space-y-4" aria-live="polite">
      {completed && <CircleCheck size={36} className="text-emerald-600" aria-hidden />}
      <PaymentStatusBadge status={current.status} />
      <p>
        {formatMoney(current.amount)} · {current.provider === 'MOCK' ? '바로 결제' : '토스 카드 결제'}
      </p>
      {unknown && (
        <>
          <p className="text-sm text-slate-600">
            승인 여부를 아직 확인하지 못했습니다. 새 결제를 시도하지 말고 기존 요청을 조회해 주세요.
          </p>
          <Button
            variant="secondary"
            disabled={check.isPending}
            onClick={() => check.mutate(current.orderId)}
          >
            승인 결과 다시 조회
          </Button>
        </>
      )}
      {check.error && <p role="alert">{check.error.message}</p>}
      <div>
        <Button asChild>
          <Link href={'/contracts/' + current.contractId}>계약 확인하기</Link>
        </Button>
      </div>
    </div>
  );
}
