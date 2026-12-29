'use client';

/*
 * features/estimates/components는 작성자가 검토하는 견적과 이전 분석을 보여 준다.
 * 이 파일은 이력을 나누어 조회하고 선택한 견적을 현재 분석 결과 또는 다른 이력과 비교한다.
 */
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/utils/currency';

import { getEstimate, getEstimateHistory, type SavedEstimate } from '../estimate.api';
import { difference, EstimateReport } from './EstimateReport';

type Props = {
  projectId: string;
  version: number;
  budget: number;
  current?: SavedEstimate;
  busy: boolean;
  onApply: (id: string) => void;
};

/** 선택한 번호가 있을 때만 상세 요청을 보낸다. 조회 실패는 해당 화면 안에서 재시도한다. */
function useSavedEstimate(id: string) {
  return useQuery({
    queryKey: ['estimate-detail', id],
    queryFn: () => getEstimate(id),
    enabled: !!id,
    retry: false,
  });
}

/** 이력은 처음 열 때 요청한다. 과거 판은 비교만 하고 현재 판의 미반영 견적만 예산에 쓸 수 있다. */
export function EstimateHistory({ projectId, version, budget, current, busy, onApply }: Props) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState('');
  const [baseline, setBaseline] = useState('');
  const list = useInfiniteQuery({
    queryKey: ['estimate-history', projectId],
    enabled: open,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => getEstimateHistory(projectId, pageParam),
    getNextPageParam: (page) => page.nextCursor,
    retry: false,
  });
  const rows = list.data?.pages.flatMap((page) => page.estimates) ?? [];
  // 이번 분석도 이력에 저장된다. 같은 견적을 고르면 이미 표시한 보고서를 다시 요청하지 않는다.
  const sameAsCurrent = selected === current?.id;
  const compareHistory = !current && !!baseline && baseline !== selected;
  const detail = useSavedEstimate(open && !sameAsCurrent ? selected : '');
  const previous = useSavedEstimate(open && compareHistory ? baseline : '');
  const report = detail.isSuccess ? detail.data : undefined;
  const comparison = current ?? previous.data;
  // 이번 분석과 같은 버전에서 다른 수량으로 만든 견적도 사용자가 직접 선택하면 반영할 수 있다.
  const canApply = report?.projectVersion === version && !report.appliedAt;

  return (
    <div className="space-y-3 border-t border-blue-200 pt-3 text-sm">
      <Button type="button" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? '이력 닫기' : '이전 견적 보기'}
      </Button>
      {open && (
        <>
          {list.isPending && <p role="status">이력을 불러오는 중…</p>}
          {list.isError && (
            <p role="alert">
              {list.error.message}{' '}
              <button type="button" className="underline" onClick={() => list.refetch()}>
                이력 다시 불러오기
              </button>
            </p>
          )}
          {list.isSuccess && !rows.length && <p>아직 저장한 견적이 없습니다.</p>}
          {rows.length > 0 && (
            <fieldset disabled={busy} className="space-y-2">
              <legend className="mb-2 font-semibold">저장한 견적</legend>
              {rows.map((entry, index) => (
                <button
                  key={entry.id}
                  type="button"
                  aria-pressed={selected === entry.id}
                  className="flex w-full flex-wrap justify-between gap-2 rounded-lg border bg-white p-3 text-left aria-pressed:border-blue-600 aria-pressed:ring-1 aria-pressed:ring-blue-600"
                  onClick={() => setSelected(entry.id)}
                >
                  <span>
                    {index + 1}.{' '}
                    {new Date(entry.createdAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} ·{' '}
                    {entry.projectVersion}판 {entry.appliedAt && '· 반영 이력'}
                    {entry.id === current?.id && ' · 이번 분석'}
                    {!current && entry.id === baseline && ' · 비교 기준'}
                  </span>
                  <strong>{formatCurrency(entry.total)}</strong>
                </button>
              ))}
              {list.hasNextPage && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={list.isFetching}
                  onClick={() => list.fetchNextPage()}
                >
                  더 보기
                </Button>
              )}
            </fieldset>
          )}
          {sameAsCurrent && <p>이번 분석과 같은 견적입니다. 비교할 다른 견적을 선택하세요.</p>}
          {selected && !sameAsCurrent && detail.isPending && <p role="status">견적을 불러오는 중…</p>}
          {detail.error && (
            <p role="alert">
              {detail.error.message}{' '}
              <button className="underline" type="button" onClick={() => detail.refetch()}>
                상세 다시 불러오기
              </button>
            </p>
          )}
          {report && (
            <>
              {compareHistory && previous.isPending && <p role="status">비교 기준을 불러오는 중…</p>}
              {compareHistory && previous.error && (
                <p role="alert">
                  {previous.error.message}{' '}
                  <button className="underline" type="button" onClick={() => previous.refetch()}>
                    비교 기준 다시 불러오기
                  </button>
                </p>
              )}
              {comparison && comparison.id !== report.id && (
                <p className="font-semibold" role="status">
                  선택한 견적이 {current ? '이번 분석' : '비교 기준'}
                  {difference(report.total, comparison.total)}
                </p>
              )}
              <div className="grid grid-cols-1 gap-2 md:auto-cols-fr md:grid-flow-col md:grid-cols-none">
                {!current && comparison && comparison.id !== report.id && (
                  <EstimateReport estimate={comparison} budget={budget} label="비교 기준" />
                )}
                <EstimateReport estimate={report} budget={budget} label="선택한 견적" />
              </div>
              {!current && rows.length > 1 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setBaseline(baseline === selected ? '' : selected)}
                >
                  {baseline === selected ? '비교 기준 해제' : '비교 기준으로 선택'}
                </Button>
              )}
              {baseline === selected && !current && <p>비교할 다른 견적을 선택하세요.</p>}
              {canApply && (
                <Button type="button" disabled={busy} onClick={() => onApply(report.id)}>
                  선택한 견적 반영
                </Button>
              )}
              {report.projectVersion !== version && <p>이전 버전의 견적은 비교만 할 수 있습니다.</p>}
            </>
          )}
        </>
      )}
    </div>
  );
}
