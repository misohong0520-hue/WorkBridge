'use client';

/*
 * features/payments/components 폴더는 의뢰인의 결제 시작과 결제창 복귀, 승인 상태 확인 화면을 구성한다.
 * 이 파일은 주문의 현재 승인 상태를 보여 주고 결과가 불분명할 때 같은 주문을 다시 조회한다.
 */

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { type Order } from '@/features/contracts/contract.types';
import { formatCurrency } from '@/utils/currency';

import { reconcileOrder } from '../payment.api';
import { PaymentStatusBadge } from './PaymentStatusBadge';

const pendingStatuses = ['CONFIRMING', 'UNKNOWN'];

/** 승인 여부가 불분명한 주문만 다시 조회한다. 승인 후 결제사 확인이 필요한 건은 작업 보류를 안내한다. */
export function PaymentResult({ order, needsCheck }: { order: Order; needsCheck?: boolean }) {
  const cache = useQueryClient();
  const check = useMutation({
    mutationFn: reconcileOrder,
    // 재조회로 대금 보관이 뒤늦게 확인된 경우 다음 작업을 이어 갈 수 있도록 계약도 갱신한다.
    onSuccess: () => cache.invalidateQueries({ queryKey: ['contracts'] }),
  });
  // 복귀 화면은 재조회 결과를 사용하되, 이후 계약에서 확인한 정산이나 환불을 이전 승인 응답으로 덮지 않는다.
  const current = pendingStatuses.includes(order.status) && check.data ? check.data : order;
  // 계약의 보관 상태와 대조 표시를 함께 본다. 이전 승인 대기 사유를 재조회로 확인한 보관 결과에 적용하지 않는다.
  const paused = order.status === 'HELD' && needsCheck;
  const completed = !paused && ['HELD', 'RELEASED'].includes(current.status);
  const unknown = pendingStatuses.includes(current.status);
  return (
    <div className="space-y-4" aria-live="polite">
      {completed && <CircleCheck size={36} className="text-emerald-600" aria-hidden />}
      <PaymentStatusBadge status={current.status} />
      <p>
        {formatCurrency(current.amount)} · {current.provider === 'MOCK' ? '바로 결제' : '토스 카드 결제'}
      </p>
      {paused && (
        <p role="status" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-950">
          결제사 확인이 끝날 때까지 납품과 검수가 중단됩니다. 다시 결제할 필요는 없습니다.
        </p>
      )}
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
      {unknown && check.error && <p role="alert">{check.error.message}</p>}
      <div>
        <Button asChild>
          <Link href={'/contracts/' + current.contractId}>계약 확인하기</Link>
        </Button>
      </div>
    </div>
  );
}
