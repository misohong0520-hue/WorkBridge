'use client';

/*
 * features/estimates/components 폴더는 공고 편집 화면에서 견적 범위와 산출 근거를 검토할 수 있게 한다.
 * 이 파일은 견적 서비스 상태를 확인하고 작업별 수량·단위 선택과 분석, 예산 적용을 연결한다.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';
import { useHealth } from '@/lib/useHealth';

import { analyzeDraft, applyEstimate, getScope, type WorkItem } from '../estimate.api';
import { EstimateHistory } from './EstimateHistory';
import { EstimateReport } from './EstimateReport';

type Props = {
  projectId: string;
  version: number;
  budget: number;
  onApplied: (budget: number, newVersion: number) => void;
};

/** 빈 입력은 0으로 보관하고 서버가 받는 1~1,000의 정수만 허용한다. */
function validQuantity(quantity: number) {
  return Number.isInteger(quantity) && quantity >= 1 && quantity <= 1000;
}

/** 같은 초안 버전의 후보와 견적만 사용한다. 적용이 끝나면 부모가 새 버전으로 패널을 열어 선택을 초기화한다. */
export function EstimatePanel({ projectId, version, budget, onApplied }: Props) {
  const health = useHealth();
  const cache = useQueryClient();
  const scope = useQuery({
    queryKey: ['estimate-scope', projectId, version],
    queryFn: () => getScope(projectId),
    enabled: !!health.data?.estimateEnabled,
    retry: false,
  });
  const [edits, setEdits] = useState<WorkItem[]>();
  const draft = scope.data?.version === version ? scope.data : undefined;
  // 범위가 잘못되거나 둘 이상의 수량을 발견한 작업은 1건으로 대신 분석하지 않고 비워 둔다.
  const original =
    draft?.work.map((item) =>
      draft.quantityRequired.includes(item.name) ? { ...item, quantity: 0 } : item,
    ) ?? [];
  const work = edits ?? original;
  const mutationKey = ['estimate', projectId];
  const analysis = useMutation({
    mutationKey,
    mutationFn: () => analyzeDraft(projectId, version, work),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['estimate-history', projectId] });
    },
  });
  const apply = useMutation({
    mutationKey,
    mutationFn: applyEstimate,
    // 변경된 예산은 공고 폼에 전달하고 목록과 상세의 반영 시각도 다시 읽는다.
    onSuccess: (result, id) => {
      void cache.invalidateQueries({ queryKey: ['estimate-history', projectId] });
      void cache.invalidateQueries({ queryKey: ['estimate-detail', id] });
      onApplied(result.budget, result.version);
      toast.success('견적 합계를 초안 예산에 반영했어요.');
    },
  });
  const error = analysis.error ?? apply.error;
  const stale = (scope.data && !draft) || (error instanceof ApiError && error.status === 409);
  const busy = analysis.isPending || apply.isPending;
  const estimate = analysis.data?.projectVersion === version ? analysis.data : undefined;

  /** 직전 분석 오류가 이력 반영 오류를 가리지 않게 한다. 특히 초안이 바뀌면 최신 버전을 다시 열어야 한다. */
  function handleApply(id: string) {
    if (analysis.isError) analysis.reset();
    apply.mutate(id);
  }

  /** 한 항목만 교체하거나 제외한다. 작업량을 고치면 이전 견적과 오류도 함께 지운다. */
  function update(name: string, value?: WorkItem) {
    analysis.reset();
    apply.reset();
    const rest = work.filter((item) => item.name !== name);
    setEdits(value ? [...rest, value] : rest);
  }

  return (
    <section className="space-y-4 rounded-2xl border border-blue-100 bg-blue-50 p-4 text-sm text-slate-900 sm:p-5">
      <h2 className="flex items-center gap-2 text-lg font-bold text-blue-950">
        <Sparkles size={18} aria-hidden />
        AI 단가 분석
      </h2>
      {health.isPending && <p role="status">견적 서비스 확인 중…</p>}
      {health.isError && (
        <p role="alert">
          서비스 상태를 확인할 수 없습니다.{' '}
          <button type="button" className="underline" onClick={() => health.refetch()}>
            다시 확인
          </button>
        </p>
      )}
      {health.data?.estimateEnabled === false && (
        <p>AI 견적이 꺼져 있습니다. 예산을 직접 입력해 주세요.</p>
      )}
      {health.data?.estimateEnabled && (
        <>
          <p>
            선택한 기능·수량·단위와 인식한 기술명만 Codex에 보냅니다. 분석 결과는 참고용이고 예산은 직접
            반영할 때만 바뀝니다.
          </p>
          <p className="text-slate-600">
            {health.data.aiProvider === 'codex-private'
              ? '같은 조건은 최대 24시간 동안 이전 분석 결과를 사용할 수 있습니다.'
              : '로그인한 ChatGPT 계정의 Codex 사용량이 차감됩니다.'}
          </p>
          {scope.isPending && <p role="status">분석할 작업을 찾는 중…</p>}
          {scope.error && (
            <p role="alert">
              {scope.error.message}{' '}
              <button type="button" className="underline" onClick={() => scope.refetch()}>
                작업 다시 불러오기
              </button>
            </p>
          )}
          {draft && !original.length && (
            <p>‘예약 5개 지점’처럼 구체적인 기능을 초안에 저장하거나 직접 예산을 입력하세요.</p>
          )}
          {draft?.truncated && (
            <p role="alert">
              16개를 초과해 일부 기능이 빠졌습니다. 초안의 범위를 좁히거나 직접 예산을 입력하세요.
            </p>
          )}
          {!!original.length && (
            <fieldset disabled={busy || !!stale} className="space-y-3">
              <legend className="mb-2 font-semibold">분석할 기능과 수량을 확인하세요</legend>
              {original.map((item) => {
                // 확인란은 처음 인식한 작업 순서대로 남겨 둬야 제외했던 작업도 다시 고를 수 있다.
                const selected = work.find((w) => w.name === item.name);
                return (
                  <div key={item.name} className="flex flex-wrap items-center gap-3">
                    <label className="mr-auto">
                      <input
                        type="checkbox"
                        checked={!!selected}
                        onChange={() => update(item.name, selected ? undefined : item)}
                      />{' '}
                      {item.name}
                      {scope.data?.defaulted.includes(item.name) &&
                        selected?.quantity === 1 &&
                        selected.unit === '건' && (
                          <span className="ml-2 text-xs">기본값 1건 · 확인해 주세요</span>
                        )}
                    </label>
                    {selected && (
                      <>
                        <input
                          aria-label={item.name + ' 수량'}
                          type="number"
                          min={1}
                          max={1000}
                          className="w-20 rounded border bg-white p-2"
                          aria-invalid={!validQuantity(selected.quantity)}
                          value={selected.quantity || ''}
                          onChange={(e) =>
                            update(item.name, { ...selected, quantity: Number(e.target.value) })
                          }
                        />
                        <select
                          aria-label={item.name + ' 단위'}
                          className="rounded border bg-white p-2"
                          value={selected.unit}
                          onChange={(e) =>
                            update(item.name, { ...selected, unit: e.target.value as WorkItem['unit'] })
                          }
                        >
                          {['건', '지점', '화면', '페이지', '개', '종', '시간', '일'].map((unit) => (
                            <option key={unit}>{unit}</option>
                          ))}
                        </select>
                        {!validQuantity(selected.quantity) && (
                          <span role="alert" className="w-full text-red-700">
                            {item.name} 수량을 1~1,000 사이의 정수로 입력하세요.
                          </span>
                        )}
                      </>
                    )}
                  </div>
                );
              })}

              <Button
                type="button"
                disabled={!work.length || work.some((item) => !validQuantity(item.quantity))}
                onClick={() => {
                  apply.reset();
                  analysis.mutate();
                }}
              >
                {analysis.isPending ? '분석 중…' : '예산 분석하기'}
              </Button>
            </fieldset>
          )}
        </>
      )}
      {apply.isPending && <p role="status">선택한 견적을 초안 예산에 반영하는 중…</p>}
      {error && !stale && (
        <p role="alert" className="text-red-700">
          {error instanceof ApiError ? error.message : '요청 결과를 확인할 수 없습니다.'}{' '}
          {analysis.isError && '다시 분석하거나 ‘예산과 일정’에서 직접 입력해 주세요.'}
        </p>
      )}
      {stale && (
        <p role="alert">
          다른 화면에서 초안을 변경했습니다.{' '}
          <button className="underline" type="button" onClick={() => window.location.reload()}>
            최신 초안 불러오기
          </button>
        </p>
      )}
      {estimate && !stale && (
        <>
          <p role="status" className="font-semibold text-blue-900">
            Codex CLI 분석 결과
          </p>
          <EstimateReport estimate={estimate} budget={budget} />
          <Button type="button" disabled={busy} onClick={() => handleApply(estimate.id)}>
            초안 예산에 반영
          </Button>
        </>
      )}
      <EstimateHistory
        projectId={projectId}
        version={version}
        budget={budget}
        current={estimate}
        busy={busy || !!stale}
        onApply={handleApply}
      />
    </section>
  );
}
