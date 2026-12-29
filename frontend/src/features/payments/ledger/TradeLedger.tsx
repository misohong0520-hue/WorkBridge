'use client';

/*
 * features/payments/ledger 폴더는 의뢰인의 지출, 프리랜서의 수익, 관리자의 정산 내역을 보여 준다.
 * 이 파일은 조회 대상에 맞게 접근 권한, 검색 조건과 합계 항목을 정해 거래 목록을 구성한다.
 */

import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';

import { AccessGate } from '@/components/common/AccessGate';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { Button } from '@/components/ui/button';
import type { Me } from '@/features/auth/useMe';
import { formatMoney } from '@/features/contracts/contract.types';
import { PracticeList } from '@/features/practice-trades/PracticeList';
import type { components } from '@/generated/api';
import { api } from '@/lib/api';

import { labels } from '../components/PaymentStatusBadge';
import { LedgerEntry } from './LedgerEntry';

const views = {
  CLIENT: { title: '결제 내역', path: '/me/payments' },
  FREELANCER: { title: '수익 내역', path: '/me/earnings' },
  ADMIN: { title: '정산 관리', path: '/admin/settlements' },
};
export type View = keyof typeof views;
type Ledger = components['schemas']['TradeLedger'];
export type Entry = Ledger['items'][number];

/** 조회 화면에 맞는 제목을 표시하고 관리자 화면은 환불 또는 정산 권한이 있는 회원에게만 연다. */
export function TradeLedger({ view }: { view: View }) {
  return (
    <main className="mx-auto max-w-5xl space-y-6 px-5 py-10">
      <header>
        <h1 className="text-2xl font-bold">{views[view].title}</h1>
      </header>
      <AccessGate role={view === 'ADMIN' ? undefined : view}>
        {(me) => {
          if (view === 'ADMIN' && !me.permissions?.some((p) => p === 'REFUNDS' || p === 'SETTLEMENTS'))
            return <EmptyState title="정산 내역을 조회할 권한이 없습니다" />;
          return <LedgerResults key={me.id} me={me} view={view} />;
        }}
      </AccessGate>
    </main>
  );
}

/** 조건별 내역을 30초마다 확인하고 서버 집계와 주문을 표시한다. 개인 거래 내역은 본인의 결제·수익 화면에서만 함께 보여 준다. */
function LedgerResults({ view, me }: { view: View; me: Me }) {
  const [query, setQuery] = useState('');
  // 같은 회원이 결제와 수익을 모두 조회할 수 있어 역할과 검색 조건까지 캐시 키에 포함한다.
  const result = useQuery({
    queryKey: ['ledger', me.id, view, query],
    gcTime: 0,
    retry: false,
    refetchInterval: 30000,
    // 수익, 지출, 관리자 보기별 경로에 적용한 검색 조건을 붙여 같은 기준의 목록과 합계를 받는다.
    queryFn: ({ signal }) => api<Ledger>(views[view].path + '?' + query, { signal }),
  });
  const { data, error } = result;
  const empty = data?.items.length === 0 && <EmptyState title="조건에 맞는 거래가 없습니다" />;
  return (
    <>
      <LedgerFilters view={view} onChange={setQuery} />
      {result.isPending && <LoadingSkeleton />}
      {error && <ErrorMessage message={error.message} onRetry={result.refetch} />}
      {data && !error && (
        <>
          {(view === 'ADMIN' || data.items.length > 0) && <Totals view={view} summary={data.summary} />}
          {view === 'ADMIN' ? (
            empty
          ) : (
            <PracticeList userId={me.id} view={view} query={query} empty={empty} />
          )}
          {data.items.map((item) => (
            <LedgerEntry key={item.orderId} item={item} view={view} me={me} />
          ))}
        </>
      )}
    </>
  );
}

/** 기간, 계약 번호와 결제 상태를 입력받아 조회 조건으로 넘긴다. 관리자에게는 불일치 건만 모아 보는 옵션도 제공한다. */
function LedgerFilters({ view, onChange }: { view: View; onChange: (query: string) => void }) {
  /** 비어 있는 필드는 건너뛰고 양끝 공백을 뺀 값만 쿼리 문자열로 묶어 목록에 전달한다. */
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const filters = new URLSearchParams();
    new FormData(event.currentTarget).forEach((value, key) => {
      if (typeof value === 'string' && value.trim()) filters.set(key, value.trim());
    });
    onChange(filters.toString());
  }
  return (
    <form
      onSubmit={submit}
      onReset={() => onChange('')}
      className="panel grid items-end gap-3 p-4 text-sm font-medium sm:grid-cols-2 lg:grid-cols-5"
    >
      <label>
        시작일
        <input name="from" type="date" className="field mt-1" />
      </label>
      <label>
        종료일
        <input name="to" type="date" className="field mt-1" />
      </label>
      <label>
        계약 번호
        <input name="contractId" maxLength={100} placeholder="전체 계약" className="field mt-1" />
      </label>
      <label>
        결제 상태
        <select name="status" className="field mt-1">
          <option value="">전체 상태</option>
          {Object.entries(labels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div className="flex gap-2">
        <Button type="reset" variant="outline">
          초기화
        </Button>
        <Button type="submit">조회</Button>
      </div>
      {view === 'ADMIN' && (
        <label className="flex items-center gap-2">
          <input type="checkbox" name="mismatch" value="1" />
          불일치만 보기
        </label>
      )}
    </form>
  );
}

/** 보관·환불액은 공통으로 표시한다. 지출 항목에는 승인액과 순지출을, 수익 항목에는 총액과 수수료·순지급액을 더해 보여 준다. */
function Totals({ view, summary: s }: { view: View; summary: Ledger['summary'] }) {
  const values: Record<string, number> = { '정산 대기': s.heldAmount, 환불액: s.refundedAmount };
  // 관리자는 승인액·순지출과 정산액·수수료를 모두 대조해야 하므로 두 조건을 모두 통과한다.
  if (view !== 'FREELANCER') Object.assign(values, { 승인액: s.approvedAmount, 순지출: s.spentAmount });
  if (view !== 'CLIENT')
    Object.assign(values, { '정산 총액': s.grossAmount, 수수료: s.feeAmount, 순지급액: s.netAmount });
  return (
    <section aria-label="기간별 합계">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {Object.entries(values).map(([label, value]) => (
          <div key={label} className="rounded-xl bg-slate-50 p-4">
            <dt className="text-sm text-slate-600">{label}</dt>
            <dd className="mt-1 text-lg font-bold tabular-nums">{formatMoney(value)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs leading-relaxed text-slate-600">
        한국 시간 기준으로 승인일, 환불 완료일, 정산일에 각각 합산합니다. 정산 대기 금액에는 기간 내
        승인된 미정산 대금과 환불 처리 중인 금액이 포함됩니다.
      </p>
    </section>
  );
}
