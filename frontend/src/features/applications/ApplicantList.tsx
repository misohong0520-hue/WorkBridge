/*
 * features/applications 폴더는 지원서 제출과 공고별 심사, 지원 결과 확인을 담당한다.
 * 이 파일은 의뢰인이 지원 조건을 비교하고 개별 지원서를 검토할 수 있도록 목록을 구성한다.
 */

import {
  type ColumnDef,
  getCoreRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from '@tanstack/react-table';
import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { formatProjectDate } from '@/features/projects/manage/project.format';
import type { Application } from '@/features/projects/project.types';
import { formatCurrency } from '@/utils/currency';

import { ApplicantDecision } from './ApplicantDecision';
import { ApplicationStatusBadge } from './ApplicationStatusBadge';

const columns: ColumnDef<Application>[] = [
  { accessorKey: 'amount' },
  { accessorKey: 'duration' },
  { accessorKey: 'createdAt', sortingFn: 'basic' },
];

const sortingOptions = {
  createdAt: '최근 지원순',
  amount: '낮은 금액순',
  duration: '짧은 기간순',
};

/** 처음에는 최신 지원부터 보여 준다. 정렬 기준을 금액이나 기간으로 바꾸면 작은 값부터 나열한다. */
export function ApplicantList({
  applicants,
  canDecide,
}: {
  applicants: Application[];
  canDecide: boolean;
}) {
  const [sorting, setSorting] = useState<SortingState>([{ id: 'createdAt', desc: true }]);
  // eslint-disable-next-line react-hooks/incompatible-library -- 표 인스턴스는 이 렌더에서만 사용하고 메모화된 하위 컴포넌트에 전달하지 않는다.
  const table = useReactTable({
    data: applicants,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    state: { sorting },
    // 정렬 후에도 수락·거절 확인 창이 원래 지원서에 붙어 있도록 행 번호 대신 지원서 ID를 쓴다.
    getRowId: (application) => application.id,
  });

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="font-bold">지원자 {applicants.length}명</h2>
        <select
          aria-label="지원자 정렬"
          value={sorting[0].id}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium"
          onChange={(event) => {
            // 정렬 기준을 한 개만 남긴다. 날짜의 내림차순은 최신순이고 금액·기간의 오름차순은 작은 값부터다.
            const id = event.target.value;
            setSorting([{ id, desc: id === 'createdAt' }]);
          }}
        >
          {Object.entries(sortingOptions).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <ol className="space-y-4">
        {table.getRowModel().rows.map(({ id, original }) => (
          <ApplicantRow key={id} application={original} canDecide={canDecide} />
        ))}
      </ol>
    </>
  );
}

/** 지원자의 제안과 프로필 링크를 표시한다. 결정이 가능한 대기 건에만 버튼을, 계약이 있는 건에는 계약 링크를 붙인다. */
function ApplicantRow({ application, canDecide }: { application: Application; canDecide: boolean }) {
  const { freelancer, status, amount, duration, message, createdAt, contractId } = application;
  return (
    <li className="panel p-5 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/freelancers/${freelancer.id}`}
          className="inline-flex min-w-0 items-center gap-3 hover:text-blue-700"
        >
          <span
            aria-hidden
            className="grid size-10 shrink-0 place-items-center rounded-full bg-indigo-50 text-sm font-bold text-indigo-700"
          >
            {freelancer.name.slice(0, 1)}
          </span>
          <span className="font-bold wrap-anywhere">{freelancer.name}</span>
          <ArrowUpRight size={16} aria-label="프로필 보기" />
        </Link>
        <ApplicationStatusBadge status={status} />
      </div>
      <dl className="my-5 grid gap-4 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-slate-500">제안 금액</dt>
          <dd className="mt-1 font-bold">{formatCurrency(amount)}</dd>
        </div>
        <div>
          <dt className="text-slate-500">작업 기간</dt>
          <dd className="mt-1 font-bold">{duration}일</dd>
        </div>
        <div>
          <dt className="text-slate-500">지원일</dt>
          <dd className="mt-1 font-bold">{formatProjectDate(createdAt)}</dd>
        </div>
      </dl>
      <p className="text-sm leading-7 wrap-anywhere whitespace-pre-wrap text-slate-700">{message}</p>
      {canDecide && status === 'PENDING' && <ApplicantDecision application={application} />}
      {contractId && (
        <Button className="mt-5" asChild>
          <Link href={`/contracts/${contractId}`}>계약 확인</Link>
        </Button>
      )}
    </li>
  );
}
