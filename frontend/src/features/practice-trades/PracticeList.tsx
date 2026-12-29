'use client';

/*
 * features/practice-trades 폴더는 예시 상대와 진행하는 거래를 회원별 개인 기록으로 관리한다.
 * 이 파일은 지원, 직접 의뢰, 계약과 거래 내역 화면에서 필요한 개인 거래만 골라 표시한다.
 */

import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { ContractActions } from '@/features/contracts/components/ContractActions';
import { formatDate } from '@/features/contracts/contract.types';
import { formatCurrency } from '@/utils/currency';

import {
  hasPracticeSignature,
  type Practice,
  practiceList,
  practicePath,
  practiceStatus,
} from './practice';

type View = 'APPLY' | 'DIRECT' | 'CLIENT' | 'FREELANCER' | 'CONTRACT';
type Props = { userId: string; view: View; query?: string; empty?: ReactNode };

/** 계약 화면은 전체를, 지원·의뢰 화면은 같은 종류만 포함한다. 수익은 정산일, 지출은 결제일을 기준으로 한국 시간의 조회 기간과 상태를 검사한다. */
function matches(trade: Practice, view: View, filters: URLSearchParams) {
  if (view === 'CONTRACT') return true;
  if (view === 'APPLY' || view === 'DIRECT') return trade.kind === view;
  if (view === 'FREELANCER' && trade.kind !== 'APPLY') return false;
  if (view === 'CLIENT' && trade.kind !== 'DIRECT') return false;
  const date = view === 'FREELANCER' ? trade.settledAt : trade.paidAt;
  if (!date) return false;
  const status = trade.settledAt ? 'RELEASED' : 'HELD';
  const id = filters.get('contractId'),
    state = filters.get('status');
  if ((id && id !== trade.id) || (state && state !== status)) return false;
  const from = filters.get('from'),
    to = filters.get('to');
  const time = Date.parse(date);
  // 두 날짜를 한국 시각 기준으로 비교한다. 종료일 자정으로 끊으면 그날 낮에 처리한 거래가 빠지므로 하루의 끝까지 포함한다.
  return (
    (!from || time >= Date.parse(from + 'T00:00:00+09:00')) &&
    (!to || time <= Date.parse(to + 'T23:59:59.999+09:00'))
  );
}

/** 내 거래에 현재 화면 조건을 적용한다. 결과가 비면 부모가 준 안내를 사용하고 수익 내역에서는 수수료와 순지급액도 표시한다. */
export function PracticeList({ userId, view, query = '', empty }: Props) {
  const trades = useQuery(practiceList(userId));
  if (trades.error)
    return <ErrorMessage message={trades.error.message} onRetry={() => trades.refetch()} />;
  if (!trades.data) return <LoadingSkeleton />;
  const filters = new URLSearchParams(query);
  // 회원의 전체 개인 거래 중 현재 화면과 조회 조건에 맞는 항목만 추린다.
  const rows = trades.data.filter((t) => matches(t, view, filters));
  if (!rows.length) return empty ?? null;
  const ledger = view === 'CLIENT' || view === 'FREELANCER';
  return (
    <ul className="mb-4 space-y-3">
      {rows.map((trade) => {
        // 지출·수익 목록은 조회 기간을 판정한 날짜를 쓰고, 다른 목록은 거래가 마지막으로 바뀐 날짜를 쓴다.
        const eventDate = view === 'CLIENT' ? trade.paidAt : trade.settledAt;
        const date = ledger && eventDate ? eventDate : trade.updatedAt;
        const paymentLabel = trade.settledAt ? '정산 완료' : '결제 완료';
        const href = practicePath(trade.id);
        const titleId = 'practice-title-' + trade.id;
        return (
          <li key={trade.id} className="panel transition hover:border-blue-400">
            <Link className="flex items-center gap-3 rounded-2xl p-5" href={href}>
              <div className="min-w-0 grow">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="rounded-md bg-blue-50 px-2 py-1 font-semibold text-blue-800">
                    {ledger ? paymentLabel : practiceStatus(trade)}
                  </span>
                  <span className="text-slate-600">
                    {trade.kind === 'APPLY' ? '지원' : '직접 의뢰'} · {trade.counterpart}
                  </span>
                </div>
                <h3 id={titleId} className="mt-2 font-bold">
                  {trade.title}
                </h3>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
                  <span>
                    {formatCurrency(trade.amount)} · {trade.duration}일
                  </span>
                  <time dateTime={date}>{formatDate(date)}</time>
                  {view === 'FREELANCER' && (
                    <span>
                      수수료 {formatCurrency(trade.fee ?? 0)} · 순지급액 {formatCurrency(trade.net ?? 0)}
                    </span>
                  )}
                  {ledger && <span className="break-all">계약 번호 {trade.id}</span>}
                </div>
              </div>
              <ArrowUpRight size={20} aria-hidden className="shrink-0 text-slate-500" />
            </Link>
            {view === 'CONTRACT' && (
              <ContractActions
                href={href}
                id={trade.id}
                titleId={titleId}
                source="practice"
                signed={hasPracticeSignature(trade)}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}
