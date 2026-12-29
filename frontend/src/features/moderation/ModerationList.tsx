'use client';

/*
 * features/moderation 폴더는 회원 신고 접수와 처리 결과 확인, 관리자의 회원·신고 관리를 담당한다.
 * 이 파일은 회원 명단, 신고 처리 목록, 내 신고 내역의 조회와 페이지 이동을 공유한다.
 */

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

import { AccessGate } from '@/components/common/AccessGate';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { Button } from '@/components/ui/button';
import type { components } from '@/generated/api';
import { api } from '@/lib/api';

import { labels, ModerationAction } from './ModerationAction';

type Member = components['schemas']['MemberInfo'];
type Report = components['schemas']['Report'];
type List = { items: (Member | Report)[]; total: number };
const paths = {
  '/admin/members': { title: '회원 관리', permission: 'MEMBERS' },
  '/admin/reports': { title: '신고 관리', permission: 'REPORTS' },
  '/me/reports': { title: '내 신고 내역', permission: null },
} as const;
const statuses: Record<Report['status'], string> = {
  RECEIVED: labels.RECEIVED,
  REVIEWING: '검토 중',
  ACTIONED: labels.ACTIONED,
  DISMISSED: labels.DISMISSED,
  CLOSED: labels.CLOSED,
};
type Path = keyof typeof paths;

/** 화면 경로로 제목과 필요한 권한을 찾는다. 내 신고 내역에는 별도의 관리자 권한을 요구하지 않는다. */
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
            <Queue key={me.id} path={path} userId={me.id} />
          )
        }
      </AccessGate>
    </main>
  );
}

/** 회원은 검색어로, 신고는 처리 상태로 조회한다. 관리자 화면에서만 본인 이외의 대상에게 조치할 수 있는 버튼을 제공한다. */
function Queue({ path, userId }: { path: Path; userId: string }) {
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const members = path === '/admin/members';
  const url = new URLSearchParams({ page: String(page) });
  if (filter) url.set(members ? 'search' : 'status', filter);
  const { data, error, isPending, refetch } = useQuery({
    // 내 신고와 관리자가 보는 전체 신고는 같은 화면을 재사용한다. 요청 경로까지 키에 넣어 서로의 결과가 섞이지 않게 한다.
    queryKey: ['moderation', path, userId, filter, page],
    // 회원, 전체 신고, 내 신고 중 현재 경로에 검색 조건과 페이지 번호를 붙여 조회한다.
    queryFn: () => api<List>(path + '?' + url.toString()),
    retry: false,
  });
  /** 검색어나 상태가 달라지면 기존 페이지가 새 결과 범위를 벗어날 수 있어 첫 페이지부터 다시 표시한다. */
  function change(value: string) {
    setFilter(value);
    setPage(1);
  }
  return (
    <>
      {members && (
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            change(String(new FormData(event.currentTarget).get('search')).trim());
          }}
        >
          <input
            type="search"
            name="search"
            className="field min-w-0"
            maxLength={100}
            placeholder="이름 또는 회원 ID"
            aria-label="회원 검색"
          />
          <Button type="submit">검색</Button>
        </form>
      )}
      {path === '/admin/reports' && (
        <select
          className="field max-w-xs"
          aria-label="신고 상태 선택"
          value={filter}
          onChange={(event) => change(event.currentTarget.value)}
        >
          <option value="">모든 상태</option>
          {Object.entries(statuses).map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
      )}
      {isPending && <LoadingSkeleton />}
      {error && <ErrorMessage message={error.message} onRetry={() => refetch()} />}
      {data && !error && (
        <>
          <p className="text-sm text-slate-500">총 {data.total}건</p>
          {!data.items.length && (
            <EmptyState title={members ? '검색 결과가 없습니다' : '신고 내역이 없습니다'} />
          )}
          {data.items.map((entry) => {
            // 신고 목록에는 대상 회원이 중첩되어 있고 회원 목록에는 바로 회원 정보가 온다. 둘에서 같은 방식으로 프로필을 표시한다.
            const report = 'status' in entry ? entry : null;
            const member = 'target' in entry ? entry.target : entry;
            const role = member.profile?.role;
            const roles = { CLIENT: '의뢰인', FREELANCER: '프리랜서' };
            const href =
              (role === 'CLIENT' ? '/clients/' : '/freelancers/') + encodeURIComponent(member.id);
            const restricted = 'restriction' in entry && Boolean(entry.restriction);
            const accountState = restricted ? '이용 제한 중' : '이용 중';
            return (
              <article className="panel space-y-3 p-5 text-sm" key={entry.id}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-base font-semibold break-words">
                    {role ? (
                      <Link href={href} className="text-blue-700 underline-offset-2 hover:underline">
                        {member.name}
                      </Link>
                    ) : (
                      member.name
                    )}
                    <span className="ml-2 text-sm font-normal text-slate-500">
                      {role ? roles[role] : '역할 미선택'}
                    </span>
                  </h2>
                  <span className="rounded-md bg-slate-100 px-2 py-1 font-semibold">
                    {report ? statuses[report.status] : accountState}
                  </span>
                </div>
                {path !== '/me/reports' && (
                  <p className="break-all text-slate-500">회원 ID {member.id}</p>
                )}
                <p className="text-xs text-slate-500">
                  {report ? '신고일' : '가입일'}{' '}
                  {new Date(entry.createdAt).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })}
                </p>
                {report && (
                  <>
                    <p className="break-words whitespace-pre-wrap">{report.reason}</p>
                    {report.result && (
                      <div className="rounded-lg bg-blue-50 p-3">
                        <h3 className="font-semibold">처리 결과</h3>
                        <p className="mt-1 break-words whitespace-pre-wrap">{report.result}</p>
                      </div>
                    )}
                  </>
                )}
                {path !== '/me/reports' && member.id !== userId && (
                  <ModerationAction
                    path={path + '/' + encodeURIComponent(entry.id)}
                    status={report?.status}
                    restricted={restricted}
                    userId={userId}
                  />
                )}
              </article>
            );
          })}
          {(page > 1 || data.total > 20) && (
            <nav aria-label="페이지 이동" className="flex items-center justify-center gap-4">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                이전
              </Button>
              <span>{page}</span>
              <Button
                size="sm"
                variant="outline"
                disabled={page * 20 >= data.total}
                onClick={() => setPage(page + 1)}
              >
                다음
              </Button>
            </nav>
          )}
        </>
      )}
    </>
  );
}
