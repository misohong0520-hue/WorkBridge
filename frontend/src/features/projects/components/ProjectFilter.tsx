/*
 * features/projects/components 폴더는 공고를 검색하고 조건에 맞는 프로젝트를 비교하거나 저장하는 화면을 모은다.
 * 이 파일은 모집 상태, 마감일 범위, 필요 기술과 예산을 고르는 필터 창을 제공한다.
 */

import * as Dialog from '@radix-ui/react-dialog';
import { SlidersHorizontal, X } from 'lucide-react';
import { type FormEvent, useState } from 'react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

import { statusOptions } from '../hooks/useProjects';

type FilterFields = {
  minBudget: string;
  maxBudget: string;
  skill: string;
  status: (typeof statusOptions)[number];
  deadlineFrom: string;
  deadlineTo: string;
};

/** 적용한 조건이 기본값과 다르면 필터 버튼에 표시하고 대화 상자를 여닫을 때 이전 오류를 지운다. */
export function ProjectFilter({
  filters,
  apply,
}: {
  filters: FilterFields;
  apply: (filters: FilterFields) => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const active = Boolean(
    filters.skill ||
    filters.minBudget ||
    filters.maxBudget ||
    filters.status !== 'OPEN' ||
    filters.deadlineFrom ||
    filters.deadlineTo,
  );
  /** 예산과 마감일의 범위가 뒤집혔으면 입력을 유지하고 오류를 안내한다. 올바른 조건만 목록에 전달한 뒤 창을 닫는다. */
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    // 공백만 있는 검색 조건은 제외할 수 있도록 한꺼번에 정리한 뒤 예산과 날짜의 앞뒤를 비교한다.
    const [skill, minBudget, maxBudget, deadlineFrom, deadlineTo] = [
      'skill',
      'minBudget',
      'maxBudget',
      'deadlineFrom',
      'deadlineTo',
    ].map((key) => String(form.get(key)).trim());
    if (minBudget && maxBudget && Number(maxBudget) < Number(minBudget)) {
      setError('최대 예산을 최소 예산 이상으로 입력해 주세요.');
      return;
    }
    // 날짜 입력란은 연·월·일 순서로 자릿수가 고정된 YYYY-MM-DD를 돌려주므로 문자열 순서와 날짜 순서가 같다.
    if (deadlineFrom && deadlineTo && deadlineTo < deadlineFrom) {
      setError('마감일 범위를 확인해 주세요.');
      return;
    }
    const status = statusOptions.find((option) => option === form.get('status')) ?? 'OPEN';
    apply({ skill, minBudget, maxBudget, status, deadlineFrom, deadlineTo });
    setOpen(false);
  }
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        setError('');
      }}
    >
      <Dialog.Trigger
        className={cn(
          'inline-flex h-10 items-center gap-2 rounded-[10px] border bg-white px-3.5 text-sm font-semibold text-slate-700 hover:border-blue-400',
          active && 'text-primary border-blue-500',
        )}
      >
        <SlidersHorizontal size={16} />
        필터{active && ' 적용 중'}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/35" />
        <Dialog.Content
          aria-describedby={undefined}
          className="panel fixed top-1/2 left-1/2 z-50 max-h-[90vh] w-[min(420px,92vw)] -translate-1/2 overflow-y-auto p-6 shadow-xl"
        >
          <div className="mb-6 flex items-center justify-between">
            <Dialog.Title className="text-xl font-bold">검색 필터</Dialog.Title>
            <Dialog.Close aria-label="닫기">
              <X size={20} />
            </Dialog.Close>
          </div>
          <form onSubmit={submit} className="grid gap-5">
            <label className="label">
              모집 상태
              <select className="field" name="status" defaultValue={filters.status}>
                <option value="OPEN">모집 중</option>
                <option value="SCHEDULED">모집 예정</option>
                <option value="CLOSED">모집 마감</option>
                <option value="ALL">전체</option>
              </select>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="label min-w-0">
                마감일 시작
                <input
                  className="field"
                  defaultValue={filters.deadlineFrom}
                  name="deadlineFrom"
                  type="date"
                />
              </label>
              <label className="label min-w-0">
                마감일 종료
                <input
                  className="field"
                  defaultValue={filters.deadlineTo}
                  name="deadlineTo"
                  type="date"
                />
              </label>
            </div>
            <label className="label">
              필요 기술
              <input
                name="skill"
                maxLength={40}
                defaultValue={filters.skill}
                className="field"
                placeholder="예) React"
              />
            </label>
            <label className="label">
              최소 예산 (원)
              <input
                name="minBudget"
                type="number"
                min={0}
                max={1000000000}
                defaultValue={filters.minBudget}
                className="field"
                placeholder="제한 없음"
              />
            </label>
            <label className="label">
              최대 예산 (원)
              <input
                name="maxBudget"
                type="number"
                min={0}
                max={1000000000}
                defaultValue={filters.maxBudget}
                className="field"
                placeholder="제한 없음"
              />
            </label>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="mt-2 flex gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  // 상세 필터만 기본값으로 돌려 검색창과 분야 선택에서 정한 조건을 유지한다.
                  apply({
                    skill: '',
                    minBudget: '',
                    maxBudget: '',
                    status: 'OPEN',
                    deadlineFrom: '',
                    deadlineTo: '',
                  });
                  setOpen(false);
                }}
              >
                초기화
              </Button>
              <Button className="flex-1">필터 적용</Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
