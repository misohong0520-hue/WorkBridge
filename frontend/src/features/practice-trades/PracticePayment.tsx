'use client';

/*
 * features/practice-trades 폴더는 예시 상대와 진행하는 거래를 회원별 개인 기록으로 관리한다.
 * 이 파일은 바로 결제와 토스 카드 결제를 제공한다. 승인 여부가 불분명한 주문을 다시 확인하고 실패하면 재시도를 안내한다.
 */

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { formatMoney } from '@/features/contracts/contract.types';
import { isTossTestKey, openTossCard } from '@/features/payments/toss';
import { ApiError } from '@/lib/api';
import { useHealth } from '@/lib/useHealth';

import { type Practice, practiceApi, practiceKey, practicePath, practicePost } from './practice';

type Order = { orderId: string; amount: number };

/** 토스 테스트 키를 검사하고 현재 거래 버전으로 주문을 요청한다. 서버 주문액이 계약 금액과 일치할 때만 카드 창을 연다. */
async function openCard(trade: Practice, key?: string) {
  if (!isTossTestKey(key)) throw new Error('토스 결제 설정을 확인해 주세요.');
  const path = practicePath(trade.id);
  const order = await practicePost<Order>(practiceApi(trade.id) + '/order', { version: trade.version });
  if (order.amount !== trade.amount) throw new Error('계약 금액을 다시 확인해 주세요.');
  await openTossCard(key, order, {
    orderName: 'WorkBridge 프로젝트 결제',
    successPath: path + '/success',
    failPath: path + '/fail',
  });
}

type Props = { trade: Practice; userId: string; busy: boolean; pay: () => void };

/** 카드 결제가 가능한지 확인해 결제 수단을 표시한다. 승인 대기 중이면 새 결제를 막고 기존 결제 결과를 다시 확인하도록 한다. */
export function PracticePayment({ trade, userId, busy, pay }: Props) {
  const health = useHealth();
  const cache = useQueryClient();
  const key = practiceKey(userId);
  /** 결제창 요청이나 승인 재확인이 끝났을 때 이 회원의 개인 거래 목록과 상세 정보를 갱신한다. */
  const refresh = () => cache.invalidateQueries({ queryKey: key });
  // openCard가 끝나거나 오류를 반환하면 해당 주문을 다시 조회한다. 결제 후 다른 주소로 이동한 경우에는 복귀 화면에서 결과를 확인한다.
  const card = useMutation({ mutationFn: () => openCard(trade, health.clientKey), onSettled: refresh });
  const reconcile = useMutation({
    // 승인 결과가 불분명할 때는 새 주문을 만들지 않고 기존 주문의 상태를 대조한다.
    mutationFn: () => practicePost(practiceApi(trade.id) + '/reconcile', {}),
    // 대조 결과를 현재 거래 상세에 먼저 반영하고 아래에서 나머지 화면도 갱신한다.
    onSuccess: (updated) => cache.setQueryData([...key, trade.id], updated),
    // 거절이 확정되면 거래 버전이 올라가 재확인 버튼과 그 안의 오류 문구가 사라진다. 화면을 갱신해도 안내가 남도록 한다.
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'PAYMENT_DECLINED') toast.error(error.message);
    },
    onSettled: refresh,
  });
  if (trade.paymentPending)
    return (
      <>
        <h2 className="text-lg font-bold">결제 확인 중</h2>
        <p className="text-sm text-slate-700">
          토스 승인 결과를 확인한 뒤 이어갈 수 있습니다. 중복 결제를 막기 위해 새 결제는 잠시 제한합니다.
        </p>
        <Button disabled={reconcile.isPending} onClick={() => reconcile.mutate()}>
          승인 결과 다시 확인
        </Button>
        {reconcile.error && (
          <p role="alert" className="form-error">
            {reconcile.error.message}
          </p>
        )}
      </>
    );
  const blocked = busy || card.isPending;
  return (
    <>
      <h2 className="text-lg font-bold">결제 · {formatMoney(trade.amount)}</h2>
      <p className="text-sm leading-6 text-slate-700">검수를 승인하면 정산 금액이 확정됩니다.</p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={blocked} onClick={pay}>
          결제 요청
        </Button>
        {health.clientKey && (
          <Button variant="outline" disabled={blocked} onClick={() => card.mutate()}>
            토스 카드 결제
          </Button>
        )}
      </div>
      {health.error && (
        <button className="text-sm text-blue-700 underline" onClick={() => health.refetch()}>
          토스 연결 다시 확인
        </button>
      )}
      {card.error && (
        <p role="alert" className="form-error">
          {card.error.message}
        </p>
      )}
    </>
  );
}
