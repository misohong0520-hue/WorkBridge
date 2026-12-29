'use client';

/*
 * features/payments/ledger 폴더는 의뢰인의 지출, 프리랜서의 수익, 관리자의 정산 내역을 보여 준다.
 * 이 파일은 주문마다 가능한 환불과 결제 대조 작업을 고르고 요청 결과를 관련 화면에 반영한다.
 */

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import type { Me } from '@/features/auth/useMe';
import { formatMoney } from '@/features/contracts/contract.types';
import { api } from '@/lib/api';

import type { Entry, View } from './TradeLedger';

type Task = { label: string; path: string; needsReason: boolean; explanation: string };

/**
 * 조회 화면, 주문 상태와 담당 권한을 기준으로 표시할 작업과 필요한 사유를 정한다.
 * 의뢰인은 이상 징후가 없는 보관 건의 환불을 요청하고, 담당자는 권한에 맞게 환불을 처리하거나 토스 내역을 대조한다.
 */
function actions(view: View, item: Entry, me: Me) {
  const choices: Task[] = [];
  if (view === 'CLIENT' && item.canRequestRefund)
    choices.push({
      label: '전액 환불 요청',
      path: '/payments/' + item.orderId + '/refunds',
      needsReason: true,
      explanation: '요청 즉시 납품과 검수가 중단됩니다. 관리자가 처리하면 이 거래가 종료됩니다.',
    });
  // 의뢰인의 환불 요청과 관리자의 처리 권한을 나눈다. 아래 두 작업은 관리자 화면에서 각각 별도 권한을 확인한다.
  if (view !== 'ADMIN') return choices;
  // 서버가 현재 담당자의 본인 결제, 대조 보류와 진행 중인 취소를 제외한 경우에만 버튼을 연다.
  if (item.canProcessRefund && item.refund && me.permissions?.includes('REFUNDS'))
    choices.push({
      label: item.refund.status === 'PROCESSING' ? '환불 처리 재확인' : '전액 환불 처리',
      path: '/admin/refunds/' + item.refund.id + '/process',
      needsReason: false,
      explanation:
        formatMoney(item.amount) + ' 전액을 환불합니다. 처리된 거래는 다시 정산할 수 없습니다.',
    });
  if (
    item.provider === 'TOSS' &&
    !['READY', 'EXPIRED'].includes(item.status) &&
    me.permissions?.includes('SETTLEMENTS')
  )
    choices.push({
      label: '토스 재조회',
      path: '/admin/settlements/' + item.orderId + '/reconcile',
      needsReason: true,
      explanation: '토스 결제 내역과 대조하고 확인된 결과를 반영합니다.',
    });
  return choices;
}
const messages: Record<string, string> = {
  FAILED: '환불이 거절되어 결제 승인 상태로 돌아갔습니다.',
  PROCESSING: '환불 결과를 확인 중입니다. 잠시 후 다시 확인해 주세요.',
  REFUNDED: '환불을 완료했습니다.',
  REQUESTED: '환불 요청이 접수됐습니다.',
  CHECKED: '주문 상태를 다시 확인했습니다.',
};

/** 주문 한 건의 작업별 설명과 확인 양식을 만들고 서버의 처리 상태에 맞는 안내를 표시한다. */
export function LedgerActions({ item, me, view }: { item: Entry; me: Me; view: View }) {
  const cache = useQueryClient();
  const task = useMutation({
    // 선택한 주문 처리 경로로 요청을 보내며 사유가 필요한 작업에서는 입력값을 함께 전달한다.
    mutationFn: ({ path, reason }: { path: string; reason?: string }) =>
      api<{ status: string }>(path, { method: 'POST', body: JSON.stringify({ reason }) }),
    // 같은 요청도 대조한 상태에 따라 결과가 다르므로 상태 코드에 맞는 안내를 고른다.
    onSuccess: ({ status }) => toast.message(messages[status] ?? '주문 내역을 확인해 주세요.'),
    // 처리 실패 시 완료로 표시하지 않고 담당자가 확인할 이유를 안내한다.
    onError: (error) => toast.error(error.message),
    // 처리 결과가 달라지는 동안 다른 화면도 같은 주문을 보고 있을 수 있어 내역, 계약, 알림, 관리 통계를 함께 갱신한다.
    onSettled: async () => {
      await Promise.all(
        ['ledger', 'contracts', 'notifications', 'admin'].map((key) =>
          cache.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });
  /** 제출한 양식의 사유가 문자열이면 선택한 작업 경로로 함께 보낸다. 사유란이 없는 작업은 해당 값을 생략한다. */
  function submit(event: FormEvent<HTMLFormElement>, path: string) {
    event.preventDefault();
    const reason = new FormData(event.currentTarget).get('reason');
    task.mutate({ path, reason: typeof reason === 'string' ? reason : undefined });
  }
  // 현재 회원이 이 주문에서 할 수 있는 작업만 펼침 목록으로 만든다. 각 양식은 선택한 작업의 경로로만 사유를 제출한다.
  return actions(view, item, me).map((action) => (
    <details key={action.path} className="text-sm">
      <summary className="cursor-pointer font-semibold text-blue-700">{action.label}</summary>
      <form className="mt-3 space-y-3" onSubmit={(event) => submit(event, action.path)}>
        <p>{action.explanation}</p>
        {action.needsReason && (
          <label className="block">
            사유
            <input
              name="reason"
              className="field mt-1"
              required
              minLength={2}
              maxLength={200}
              placeholder="개인정보는 입력하지 마세요"
            />
          </label>
        )}
        <Button type="submit" disabled={task.isPending}>
          {action.label} 확인
        </Button>
      </form>
    </details>
  ));
}
