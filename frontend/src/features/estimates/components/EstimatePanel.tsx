'use client';

/*
 * features/estimates/components 폴더는 공고 편집 화면에서 견적 범위와 산출 근거를 검토할 수 있게 한다.
 * 이 파일은 견적 서비스 상태를 확인하고 작업별 수량·단위 선택과 분석, 예산 적용을 연결한다.
 */

import { useMutation, useQuery } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { useHealth } from '@/lib/useHealth';

import { analyzeDraft, applyEstimate, getScope, type WorkItem } from '../estimate.api';

const notices = {
  codex:
    '선택한 기능과 수량, 단위, 기술명을 Codex CLI로 분석합니다. 로그인한 ChatGPT 계정의 사용량이 차감됩니다.',
  'codex-private':
    '초안 제목과 설명, 필요 기술에서 찾은 기능명과 기술명만 Codex에 전송합니다. 선택한 기능의 단위와 수량도 함께 보냅니다.',
  disabled: 'AI 견적이 꺼져 있습니다. 예산을 직접 입력해 주세요.',
};

type Props = {
  projectId: string;
  version: number;
  onApplied: (budget: number, newVersion: number) => void;
};

/** 저장된 초안과 같은 버전의 작업과 견적만 보여 준다. 분석한 결과는 사용자가 반영을 선택할 때까지 입력 예산과 분리한다. */
export function EstimatePanel({ projectId, version, onApplied }: Props) {
  const health = useHealth();
  const scope = useQuery({
    queryKey: ['estimate-scope', projectId, version],
    // 가격을 산출하기 전 초안에서 인식한 작업 목록부터 받아 사용자가 범위를 조정할 수 있게 한다.
    queryFn: () => getScope(projectId),
    enabled: !!health.data?.estimateEnabled,
  });
  const [edits, setEdits] = useState<{ version: number; work: WorkItem[] }>();
  // 다른 버전의 편집 내역이 남아 있어도 현재 초안에서 확인한 작업만 분석 대상으로 삼는다.
  const original = scope.data?.version === version ? scope.data.work : [];
  const work = edits?.version === version ? edits.work : original;
  const analysis = useMutation({
    // 분석 버튼은 작업을 하나 이상 선택하고 각 수량이 1~1,000 사이 정수일 때만 활성화된다. 선택한 작업과 초안 버전을 함께 보낸다.
    mutationFn: () => analyzeDraft(projectId, version, work.length ? work : undefined),
  });
  /** 이름이 같은 작업을 새 값으로 교체하거나 선택에서 뺀다. 작업 조건이 바뀌면 이전 분석 결과도 지운다. */
  function update(name: string, value?: WorkItem) {
    analysis.reset();
    // 기존 항목을 먼저 빼야 수량 수정이 같은 작업의 중복 등록으로 이어지지 않는다.
    const rest = work.filter((w) => w.name !== name);
    setEdits({ version, work: value ? [...rest, value] : rest });
  }
  const apply = useMutation({
    // 화면에 표시한 숫자를 다시 보내지 않고 견적 ID만 전달한다. 서버가 저장한 합계로 초안 예산을 변경한다.
    mutationFn: applyEstimate,
    // 서버에서 갱신한 예산과 버전을 함께 전달해 다음 저장이 이전 초안 버전을 참조하지 않도록 한다.
    onSuccess: (result) => {
      onApplied(result.budget, result.version);
      toast.success('견적 합계를 초안 예산에 반영했어요.');
      analysis.reset();
    },
  });
  const estimate = analysis.data;
  const error = analysis.error ?? apply.error;
  const busy = analysis.isPending || apply.isPending;
  if (!health.data?.estimateEnabled) {
    return (
      <aside
        className="rounded-2xl border border-blue-100 bg-blue-50 p-5 text-sm text-blue-950"
        role="status"
      >
        {health.isPending ? '견적 서비스 확인 중…' : 'AI 견적 준비 중입니다. 예산을 직접 입력해 주세요.'}
      </aside>
    );
  }
  return (
    <section className="space-y-4 rounded-2xl border border-blue-100 bg-blue-50 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-bold text-blue-950">
          <Sparkles size={18} aria-hidden />
          AI 단가 분석
        </h2>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            // 이전 견적을 반영하다 생긴 오류는 새 분석 결과와 관계없으므로 먼저 비운다.
            apply.reset();
            analysis.mutate();
          }}
          disabled={
            busy ||
            scope.data?.version !== version ||
            !work.length ||
            work.some((w) => w.quantity < 1 || w.quantity > 1000 || !Number.isInteger(w.quantity))
          }
        >
          {analysis.isPending ? '분석 중…' : '예산 분석하기'}
        </Button>
      </div>
      <div className="space-y-2 text-sm text-blue-900">
        <p>
          {notices[health.data.aiProvider]}
          {health.data.aiProvider !== 'codex-private' && ' 분석 후 예산을 직접 수정할 수 있습니다.'}
        </p>
        {health.data.aiProvider === 'codex-private' && (
          <p>
            견적은 참고용이며, 작업 범위가 같으면 최대 24시간 동안 이전 결과를 사용할 수 있습니다. ‘초안
            예산에 반영’을 눌러야 예산이 바뀝니다.
          </p>
        )}
      </div>
      <fieldset disabled={busy} className="space-y-2 text-sm">
        <legend className="mb-2 font-semibold">분석할 기능과 수량을 확인하세요</legend>
        {scope.error && <p role="alert">{scope.error.message}</p>}
        {!scope.isPending && !original.length && (
          <p>구체적인 기능을 초안에 저장하거나 직접 예산을 입력하세요.</p>
        )}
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
              </label>
              {selected && (
                <>
                  <input
                    aria-label={item.name + ' 수량'}
                    type="number"
                    min={1}
                    max={1000}
                    className="w-20 rounded border bg-white p-2"
                    value={selected.quantity || ''}
                    onChange={(e) =>
                      update(item.name, { ...selected, quantity: Number(e.target.value) })
                    }
                  />
                  <select
                    aria-label={item.name + ' 단위'}
                    className="rounded border bg-white p-2"
                    value={selected.unit}
                    onChange={(e) => update(item.name, { ...selected, unit: e.target.value })}
                  >
                    {['건', '지점', '화면', '페이지', '개', '종', '시간', '일'].map((unit) => (
                      <option key={unit}>{unit}</option>
                    ))}
                  </select>
                </>
              )}
            </div>
          );
        })}
      </fieldset>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error.message}
        </p>
      )}
      {estimate?.projectVersion === version && (
        <div className="rounded-xl bg-white p-4">
          <p role="status" className="mb-3 text-sm font-semibold text-blue-900">
            Codex CLI 분석 결과
          </p>
          <ul className="divide-y divide-slate-100">
            {estimate.items.map((line, index) => (
              <li key={index} className="py-3 text-sm">
                <div className="flex flex-wrap justify-between gap-1 font-semibold">
                  <span>{line.name}</span>
                  <span>
                    {line.quantity}
                    {line.unit} × {line.unitPrice.toLocaleString('ko-KR')}원
                  </span>
                </div>
                <p className="mt-1 text-slate-600">
                  {line.description} · {line.reason}
                </p>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <strong>합계 {estimate.total.toLocaleString('ko-KR')}원</strong>
            <Button type="button" disabled={busy} onClick={() => apply.mutate(estimate.id)}>
              초안 예산에 반영
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
