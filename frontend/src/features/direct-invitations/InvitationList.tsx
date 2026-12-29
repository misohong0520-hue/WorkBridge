'use client';

/*
 * features/direct-invitations는 회원이 주고받은 직접 의뢰와 응답을 관리한다.
 * 이 파일은 주소의 방향·상태 조건으로 이력을 한 페이지씩 조회한 뒤 각 의뢰를 InvitationCard에 넘긴다.
 */

import { useInfiniteQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { parseAsStringLiteral, useQueryStates } from 'nuqs';

import { AccessGate } from '@/components/common/AccessGate';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { Button } from '@/components/ui/button';
import { PracticeList } from '@/features/practice-trades/PracticeList';
import { ProfileReminder } from '@/features/profile/components/ProfileReminder';
import type { components } from '@/generated/api';
import { apiClient, ApiError } from '@/lib/api';

import { InvitationCard, statusLabel } from './InvitationCard';

const directions = [
  { value: null, label: '전체' },
  { value: 'received', label: '받은 의뢰' },
  { value: 'sent', label: '보낸 의뢰' },
] as const;
type Status = components['schemas']['Invitation']['status'];
const statuses = Object.keys(statusLabel) as Status[];
const params = {
  direction: parseAsStringLiteral(['received', 'sent'] as const),
  status: parseAsStringLiteral(statuses),
};

/** 로그인한 회원의 ID로 조회 결과를 구분한다. 로그아웃하면 목록을 화면에서 제거한다. */
export function InvitationList() {
  return <AccessGate>{(me) => <Inbox userId={me.id} />}</AccessGate>;
}

/** 조건을 바꾸면 첫 페이지부터 다시 읽는다. 알림이 누락돼도 열린 목록은 30초마다 최신 결과를 확인한다. */
function useInvitationHistory(userId: string) {
  const [filters, update] = useQueryStates(params, { history: 'push' });
  const { direction, status } = filters;
  const history = useInfiniteQuery({
    queryKey: ['invitations', userId, filters],
    initialPageParam: null as string | null,
    // 첫 페이지는 위치를 생략한다. 이후 페이지는 직전 응답의 마지막 의뢰 번호를 기준으로 이어서 읽는다.
    queryFn: async ({ pageParam, signal }) => {
      const query = {
        direction: direction ?? undefined,
        status: status ?? undefined,
        cursor: pageParam ?? undefined,
      };
      const { data, error, response } = await apiClient.GET('/api/v1/me/invitations/history', {
        params: { query },
        signal,
      });
      if (error) throw new ApiError(error.message, response.status, error.code);
      return data;
    },
    getNextPageParam: (page) => page.nextCursor,
    gcTime: 0,
    refetchInterval: 30_000,
  });
  return { filters, update, history };
}

/** 방향과 상태를 독립적으로 선택한다. 주소에도 조건을 남겨 뒤로 가거나 새로고침해도 같은 목록을 연다. */
function Filters({
  filters,
  update,
}: Pick<ReturnType<typeof useInvitationHistory>, 'filters' | 'update'>) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div role="group" aria-label="의뢰 방향" className="flex flex-wrap gap-1.5">
        {directions.map(({ value, label }) => (
          <Button
            key={label}
            size="sm"
            variant={filters.direction === value ? 'default' : 'outline'}
            aria-pressed={filters.direction === value}
            onClick={() => void update({ direction: value })}
          >
            {label}
          </Button>
        ))}
      </div>
      <label className="flex items-center gap-2 text-sm font-medium">
        의뢰 상태
        <select
          className="field bg-white"
          value={filters.status ?? ''}
          onChange={(event) =>
            void update({ status: statuses.find((s) => s === event.target.value) ?? null })
          }
        >
          <option value="">전체 상태</option>
          {statuses.map((status) => (
            <option key={status} value={status}>
              {statusLabel[status]}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

/** 개인 거래는 별도 상태를 사용하므로 필터를 지정하지 않은 전체 내역에만 합쳐서 보여 준다. */
function Inbox({ userId }: { userId: string }) {
  const { filters, update, history } = useInvitationHistory(userId);
  const { data, error, isFetching, hasNextPage, fetchNextPage, refetch } = history;
  const items = data?.pages.flatMap((page) => page.items) ?? [];
  const filtered = !!(filters.direction || filters.status);
  const received = items.some((invite) => invite.status === 'PENDING' && invite.freelancerId === userId);
  return (
    <>
      <Filters filters={filters} update={update} />
      {received && <ProfileReminder role="FREELANCER" />}
      {!filtered && (
        <PracticeList
          userId={userId}
          view="DIRECT"
          empty={
            data &&
            !items.length && (
              <EmptyState
                title="아직 주고받은 의뢰가 없습니다"
                description="프리랜서 프로필에서 모집 중인 내 공고를 골라 의뢰할 수 있습니다."
                action={
                  <Button asChild>
                    <Link href="/freelancers">프리랜서 찾기</Link>
                  </Button>
                }
              />
            )
          }
        />
      )}
      {history.isPending && <LoadingSkeleton />}
      {filtered && data && !items.length && (
        <EmptyState
          title="조건에 맞는 의뢰가 없습니다."
          action={
            <Button variant="outline" onClick={() => void update(null)}>
              전체 내역 보기
            </Button>
          }
        />
      )}
      {items.length > 0 && (
        <ul className="space-y-4" aria-label="회원 간 직접 의뢰" aria-busy={isFetching}>
          {items.map((invite) => (
            <InvitationCard key={invite.id} invite={invite} userId={userId} />
          ))}
        </ul>
      )}
      {/* 다음 페이지 요청만 실패한 경우에는 이미 읽은 내역을 유지하고 실패한 페이지부터 다시 읽는다. */}
      {error && (
        <ErrorMessage
          message={error.message}
          onRetry={() => (history.isFetchNextPageError ? fetchNextPage() : refetch())}
        />
      )}
      {hasNextPage && !error && (
        <Button
          className="mx-auto mt-5 flex"
          variant="outline"
          disabled={isFetching}
          onClick={() => void fetchNextPage()}
        >
          {history.isFetchingNextPage ? '불러오는 중…' : '의뢰 더 보기'}
        </Button>
      )}
    </>
  );
}
