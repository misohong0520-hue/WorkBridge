'use client';

/*
 * features/metrics 폴더는 관리자가 기간과 데이터 구분에 따라 서비스 통계를 확인하는 화면을 모은다.
 * 이 파일은 통계 조회 권한을 확인하고 기간·자료 구분·거래 상태 조건을 서버에 전달한다.
 */

import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';

import { AccessGate } from '@/components/common/AccessGate';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { Button } from '@/components/ui/button';
import { statusName } from '@/features/contracts/contract.types';
import { formatDeadlineInput } from '@/features/projects/manage/project.format';
import type { components } from '@/generated/api';
import { api } from '@/lib/api';

import { MetricsSummary } from './MetricsSummary';

type Metrics = components['schemas']['AdminMetrics'];
const scopes: Record<Metrics['scope'], string> = {
  TEST: '회원 활동',
  SEED: '초기 등록 자료',
  ALL: '전체 데이터',
};

/** 로그인한 회원의 통계 권한을 확인한 뒤 조회 폼을 열거나 접근할 수 없음을 안내한다. */
export function MetricsDashboard() {
  return (
    <main className="mx-auto max-w-5xl space-y-6 px-5 py-10">
      <header>
        <h1 className="mb-2 text-2xl font-bold tracking-tight">운영 통계</h1>
        <p className="text-sm text-slate-600">한국 시간 기준으로 집계합니다.</p>
      </header>
      <AccessGate>
        {(me) =>
          me.permissions?.includes('METRICS') ? (
            <Report key={me.id} userId={me.id} />
          ) : (
            <EmptyState title="통계를 조회할 권한이 없습니다" />
          )
        }
      </AccessGate>
    </main>
  );
}

/** 이번 달 첫날부터 오늘까지의 회원 활동을 기본으로 조회한다. 사용자와 검색 조건별로 결과를 나누고 1분마다 갱신한다. */
function Report({ userId }: { userId: string }) {
  // 조회 화면을 연 시점의 한국 날짜로 월 시작일과 종료일을 함께 정한다.
  const [today] = useState(() => formatDeadlineInput(new Date()));
  // 날짜는 YYYY-MM-DD 형식이다. 앞의 연도와 월에 01을 붙여 월초를 만들고 회원 활동(TEST)만 먼저 조회한다.
  const [query, setQuery] = useState(() =>
    new URLSearchParams({ from: today.slice(0, 8) + '01', to: today, scope: 'TEST' }).toString(),
  );
  const { data, error, refetch, isFetching } = useQuery({
    queryKey: ['admin', 'metrics', userId, query],
    // 기간이나 분류가 달라지면 이전 조회를 취소할 수 있도록 요청에 취소 신호를 붙인다.
    queryFn: ({ signal }) => api<Metrics>('/admin/metrics?' + query, { signal }),
    // 이 통계를 보는 화면이 사라지면 해당 조회 결과도 보관하지 않는다.
    gcTime: 0,
    refetchOnMount: 'always',
    retry: false,
    refetchInterval: 60_000,
  });
  /** 값이 채워진 항목만 검색 조건으로 변환한다. 조건을 바꾸지 않고 조회를 누르면 현재 결과를 즉시 다시 가져온다. */
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    new FormData(event.currentTarget).forEach((value, name) => {
      if (typeof value === 'string' && value) params.set(name, value);
    });
    const updated = params.toString();
    if (updated === query) void refetch();
    else setQuery(updated);
  }
  return (
    <>
      <form
        className="panel grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto] lg:items-end"
        onSubmit={submit}
      >
        <label className="label min-w-0">
          시작일
          <input
            className="field min-w-0"
            name="from"
            type="date"
            required
            defaultValue={today.slice(0, 8) + '01'}
          />
        </label>
        <label className="label min-w-0">
          종료일
          <input className="field min-w-0" name="to" type="date" required defaultValue={today} />
        </label>
        <label className="label">
          데이터 구분
          <select className="field" name="scope" defaultValue="TEST">
            {Object.entries(scopes).map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="label">
          현재 거래 상태
          <select className="field" name="status">
            <option value="">전체 상태</option>
            {Object.entries(statusName).map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" className="h-11" disabled={isFetching}>
          {isFetching ? '조회 중' : '조회'}
        </Button>
      </form>
      {error && <ErrorMessage message={error.message} onRetry={() => refetch()} />}
      {!error && !data && <LoadingSkeleton />}
      {!error && data && (
        <section className="space-y-5" aria-live="polite">
          <h2 className="text-base font-semibold">
            {data.from} ~ {data.to} · {scopes[data.scope]} ·{' '}
            {data.status ? statusName[data.status] : '전체 상태'}
          </h2>
          <MetricsSummary metrics={data} />
        </section>
      )}
    </>
  );
}
