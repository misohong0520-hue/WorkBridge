/*
 * features/admin-metrics는 관리자의 운영 통계 조회와 비교를 맡는다.
 * 이 파일은 주소에 저장할 조건과 아직 조회하지 않은 입력을 구분하고 조회 버튼을 눌렀을 때만 조건을 전달한다.
 */

import { type inferParserType, parseAsString, parseAsStringLiteral } from 'nuqs';
import { type FormEvent, useState } from 'react';

import { Button } from '@/components/ui/button';
import { type ContractStatus, statusName } from '@/features/contracts/contract.types';
import { formatDeadlineInput } from '@/features/projects/manage/project.format';
import type { components } from '@/generated/api';

type Period = components['schemas']['MetricsPeriod'];
export const scopes: Record<Period['scope'], string> = {
  TEST: '회원 활동',
  SEED: '초기 등록 자료',
  ALL: '전체 데이터',
};

export const metricsParams = {
  from: parseAsString,
  to: parseAsString,
  scope: parseAsStringLiteral(Object.keys(scopes) as Period['scope'][]).withDefault('TEST'),
  status: parseAsStringLiteral(Object.keys(statusName) as ContractStatus[]),
  compare: parseAsStringLiteral(['previous'] as const),
};
export type Filters = inferParserType<typeof metricsParams>;
type FilterProps = {
  filters: Filters;
  report?: Period;
  busy: boolean;
  onApply: (filters: Filters) => void;
};

/** 이번 달에는 서버가 응답한 날짜를 표시한다. 직접 수정하면 양쪽 날짜를 고정해 자동 갱신 중에도 입력을 유지한다. */
export function MetricsFilters({ filters, report, busy, onApply }: FilterProps) {
  const [draft, setDraft] = useState(filters);
  const automatic = draft.from === null && draft.to === null;
  // 고정 기간에서 이번 달로 돌아가는 중에는 아직 서버의 이번 달 응답이 없어 한국 날짜를 미리 표시한다.
  const currentMonth = filters.from === null && filters.to === null ? report : undefined;
  const today = currentMonth?.to ?? formatDeadlineInput(new Date());
  const from = automatic ? (currentMonth?.from ?? today.slice(0, 8) + '01') : (draft.from ?? '');
  const to = automatic ? today : (draft.to ?? '');
  const reversed = Boolean(from && to && from > to);

  /** 시작일과 종료일이 뒤바뀐 경우에는 결과를 바꾸지 않고 입력란 아래에서 이유를 안내한다. */
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reversed) onApply(draft);
  }

  return (
    <form className="panel space-y-4 p-5" onSubmit={submit}>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="label min-w-0">
          시작일
          <input
            className="field min-w-0"
            type="date"
            required
            max="9999-12-31"
            value={from}
            onChange={(event) => setDraft({ ...draft, from: event.target.value, to })}
          />
        </label>
        <label className="label min-w-0">
          종료일
          <input
            className="field min-w-0"
            type="date"
            required
            max="9999-12-31"
            value={to}
            aria-invalid={reversed}
            aria-describedby={reversed ? 'metrics-date-error' : undefined}
            onChange={(event) => setDraft({ ...draft, from, to: event.target.value })}
          />
        </label>
        <label className="label">
          데이터 구분
          <select
            className="field"
            value={draft.scope}
            onChange={(event) =>
              setDraft({ ...draft, scope: metricsParams.scope.parse(event.target.value) ?? 'TEST' })
            }
          >
            {Object.entries(scopes).map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="label">
          현재 거래 상태
          <select
            className="field"
            value={draft.status ?? ''}
            onChange={(event) =>
              setDraft({ ...draft, status: metricsParams.status.parse(event.target.value) })
            }
          >
            <option value="">전체 상태</option>
            {Object.entries(statusName).map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {reversed && (
        <p id="metrics-date-error" role="alert" className="form-error">
          종료일은 시작일과 같거나 이후여야 합니다.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Button
          type="button"
          variant={automatic ? 'secondary' : 'outline'}
          size="sm"
          aria-pressed={automatic}
          onClick={() => setDraft({ ...draft, from: null, to: null })}
        >
          이번 달
        </Button>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={draft.compare === 'previous'}
            onChange={(event) =>
              setDraft({ ...draft, compare: event.target.checked ? 'previous' : null })
            }
          />
          직전 기간과 비교
        </label>
        <Button type="submit" className="w-full sm:ml-auto sm:w-auto" disabled={busy || reversed}>
          {busy ? '조회 중' : '조회'}
        </Button>
      </div>
    </form>
  );
}
