'use client';

/*
 * features/moderation은 신고 접수와 내역 확인, 담당자의 신고 처리와 회원 관리를 맡는다.
 * 이 파일은 접근 권한에 맞춰 조회 조건과 목록을 표시하고 처리할 수 있는 항목을 조치 화면에 전달한다.
 */

import { type FormEvent, Suspense } from 'react';

import { AccessGate } from '@/components/common/AccessGate';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { Button } from '@/components/ui/button';

import { ModerationCard } from './ModerationCard';
import { type Path, paths, statuses, useModeration } from './useModeration';

type QueueProps = { path: Path; userId: string; canManageMembers: boolean };
type QueueState = ReturnType<typeof useModeration>;

/** 경로에 필요한 권한이 있는지 확인한다. 내 신고 내역은 관리 권한 없이도 볼 수 있다. */
export function ModerationList({ path }: { path: Path }) {
  const { title, permission } = paths[path];
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-5 py-10">
      <h1 className="text-2xl font-bold">{title}</h1>
      <AccessGate>
        {(me) =>
          permission && !me.permissions?.includes(permission) ? (
            <EmptyState title="접근 권한이 없습니다" />
          ) : (
            <Suspense fallback={<LoadingSkeleton />}>
              <Queue
                key={me.id}
                path={path}
                userId={me.id}
                canManageMembers={!!me.permissions?.includes('MEMBERS')}
              />
            </Suspense>
          )
        }
      </AccessGate>
    </main>
  );
}

/** 회원 이름 또는 정확한 회원 번호를 이용 상태와 함께 검색한다. 주소가 바뀌면 적용한 조건을 복원한다. */
function MemberSearch({ search, state, searchMembers }: QueueState) {
  /** 입력 도중에는 목록을 유지하고 검색 버튼을 눌렀을 때 두 조건을 함께 적용한다. */
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    searchMembers(String(form.get('search')), String(form.get('state')));
  }
  return (
    <form className="grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end" onSubmit={submit}>
      <label className="label min-w-0">
        회원 검색
        <input
          type="search"
          name="search"
          defaultValue={search}
          className="field min-w-0"
          maxLength={128}
          placeholder="이름 또는 회원 ID"
        />
      </label>
      <label className="label">
        이용 상태
        <select className="field" aria-label="이용 상태 선택" name="state" defaultValue={state ?? ''}>
          <option value="">모든 상태</option>
          <option value="ACTIVE">이용 중</option>
          <option value="RESTRICTED">이용 제한 중</option>
        </select>
      </label>
      <Button type="submit">검색</Button>
    </form>
  );
}

/** 신고 관리와 내 신고 화면에서 동일한 상태 이름을 사용한다. 선택 즉시 첫 페이지를 조회한다. */
function ReportFilter({ status, selectStatus }: QueueState) {
  return (
    <label className="label sm:max-w-xs">
      신고 상태
      <select
        className="field"
        aria-label="신고 상태 선택"
        value={status ?? ''}
        onChange={(event) => void selectStatus(event.currentTarget.value)}
      >
        <option value="">모든 상태</option>
        {Object.entries(statuses).map(([code, label]) => (
          <option key={code} value={code}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** 유효한 페이지에서만 이전과 다음 버튼을 활성화하고 전체 페이지 수를 안내한다. */
function Pagination({ page, lastPage, moveTo }: QueueState) {
  if (lastPage <= 1) return null;
  return (
    <nav aria-label="페이지 이동" className="flex items-center justify-center gap-4">
      <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => void moveTo(page - 1)}>
        이전
      </Button>
      <span>
        {page} / {lastPage}
      </span>
      <Button
        size="sm"
        variant="outline"
        disabled={page >= lastPage}
        onClick={() => void moveTo(page + 1)}
      >
        다음
      </Button>
    </nav>
  );
}

/** 조건별 결과를 표시하고 권한이 사라지거나 갱신에 실패하면 이전 내용을 숨긴다. */
function Queue(props: QueueProps) {
  const { path, userId } = props;
  const queue = useModeration(path, userId);
  const { data, error, isPending, refetch } = queue.list;
  const members = path === '/admin/members';
  if (queue.denied && error) return <ErrorMessage message={error.message} />;
  return (
    <>
      {members ? (
        <MemberSearch key={JSON.stringify([queue.search, queue.state])} {...queue} />
      ) : (
        <ReportFilter {...queue} />
      )}
      {isPending && <LoadingSkeleton />}
      {error && <ErrorMessage message={error.message} onRetry={() => refetch()} />}
      {data && !error && (
        <>
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm text-slate-600" role="status">
              총 {data.total.toLocaleString('ko-KR')}건
            </p>
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              새로고침
            </Button>
          </div>
          {!data.items.length && queue.page <= queue.lastPage && (
            <EmptyState title={members ? '검색 결과가 없습니다' : '신고 내역이 없습니다'} />
          )}
          {data.items.map((entry) => (
            <ModerationCard key={entry.id} {...props} entry={entry} />
          ))}
          <Pagination {...queue} />
        </>
      )}
    </>
  );
}
