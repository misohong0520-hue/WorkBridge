'use client';

/*
 * features/admin-metrics는 관리자 통계를 조회하고 기간별 변화를 보여 준다.
 * 이 파일은 권한을 확인하고 주소에 적용된 검색 조건으로 서버를 조회해 입력 화면과 요약 화면에 연결한다.
 */

import { useQuery } from '@tanstack/react-query';
import { useQueryStates } from 'nuqs';
import { Suspense } from 'react';

import { AccessGate } from '@/components/common/AccessGate';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { statusName } from '@/features/contracts/contract.types';
import { apiClient, ApiError } from '@/lib/api';

import { type Filters, MetricsFilters, metricsParams, scopes } from './MetricsFilters';
import { MetricsSummary } from './MetricsSummary';

/** 통계 담당자에게만 주소의 검색 조건을 읽는 화면을 연다. 계정이 바뀌면 이전 입력도 비운다. */
export function MetricsDashboard() {
  return (
    <main className="mx-auto max-w-5xl space-y-6 px-5 py-10">
      <header>
        <h1 className="mb-2 text-2xl font-bold tracking-tight">운영 통계</h1>
        <p className="text-sm text-slate-600">한국 시간 기준으로 집계하며 1분마다 갱신합니다.</p>
      </header>
      <AccessGate>
        {(me) =>
          me.permissions?.includes('METRICS') ? (
            <Suspense fallback={<LoadingSkeleton />}>
              <Report key={me.id} userId={me.id} />
            </Suspense>
          ) : (
            <EmptyState title="통계를 조회할 권한이 없습니다" />
          )
        }
      </AccessGate>
    </main>
  );
}

/** 날짜를 생략하면 갱신할 때마다 서버가 이번 달을 계산한다. 조건 변경 시 이전 요청을 취소하고 실패하면 오류를 전달한다. */
function useMetrics(userId: string, filters: Filters) {
  return useQuery({
    queryKey: ['admin', 'metrics', userId, filters],
    queryFn: async ({ signal }) => {
      const { from, to, scope, status, compare } = filters;
      const query = {
        from: from ?? undefined,
        to: to ?? undefined,
        scope,
        status: status ?? undefined,
        compare: compare ?? undefined,
      };
      const { data, error, response } = await apiClient.GET('/api/v1/admin/metrics', {
        params: { query },
        signal,
      });
      if (error) throw new ApiError(error.message, response.status, error.code);
      return data;
    },
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    retry: false,
    refetchInterval: 60_000,
  });
}

/** 적용된 조건이 바뀔 때만 입력창을 초기화한다. 권한 회수 등으로 갱신이 실패하면 마지막 집계를 숨긴다. */
function Report({ userId }: { userId: string }) {
  const [filters, update] = useQueryStates(metricsParams, { history: 'push' });
  const { data, error, refetch, isFetching } = useMetrics(userId, filters);
  const filterKey = JSON.stringify(filters);

  /** 같은 조건은 즉시 다시 조회하고, 바뀐 조건은 뒤로 가기로 복원할 수 있게 주소에 남긴다. */
  function applyFilters(next: Filters) {
    if (JSON.stringify(next) === filterKey) void refetch();
    else void update(next);
  }

  return (
    <>
      <MetricsFilters
        key={filterKey}
        filters={filters}
        report={data}
        busy={isFetching}
        onApply={applyFilters}
      />
      {error && <ErrorMessage message={error.message} onRetry={() => refetch()} />}
      {!error && !data && <LoadingSkeleton />}
      {!error && data && (
        <section className="space-y-5" aria-live="polite">
          <header className="space-y-1">
            <h2 className="text-base font-semibold">
              {data.from} ~ {data.to} · {scopes[data.scope]} ·{' '}
              {data.status ? statusName[data.status] : '전체 상태'}
            </h2>
            {data.previous && (
              <p className="text-sm text-slate-600">
                직전 기간 {data.previous.from} ~ {data.previous.to}
              </p>
            )}
          </header>
          <MetricsSummary metrics={data} />
        </section>
      )}
    </>
  );
}
