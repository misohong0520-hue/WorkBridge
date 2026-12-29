/*
 * features/moderation은 내 신고와 담당자의 신고·회원 목록을 관리한다.
 * 이 파일은 주소에서 조회 조건을 복원하고 권한별 API에 필요한 조건만 보내 목록과 페이지 이동을 연결한다.
 */

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { parseAsInteger, parseAsString, parseAsStringLiteral, useQueryStates } from 'nuqs';
import { useEffect } from 'react';

import type { components } from '@/generated/api';
import { apiClient, ApiError } from '@/lib/api';

export const paths = {
  '/admin/members': { title: '회원 관리', permission: 'MEMBERS' },
  '/admin/reports': { title: '신고 관리', permission: 'REPORTS' },
  '/me/reports': { title: '내 신고 내역', permission: null },
} as const;
export type Path = keyof typeof paths;
type Report = components['schemas']['Report'];
export const statuses: Record<Report['status'], string> = {
  RECEIVED: '접수',
  REVIEWING: '검토 중',
  ACTIONED: '조치 완료',
  DISMISSED: '기각',
  CLOSED: '종결',
};
const pageSize = 20;
const params = {
  page: parseAsInteger.withDefault(1),
  search: parseAsString.withDefault(''),
  state: parseAsStringLiteral(['ACTIVE', 'RESTRICTED'] as const),
  status: parseAsStringLiteral(Object.keys(statuses) as Report['status'][]),
};

/** 조회 조건과 로그인 계정을 구분해 1분마다 갱신한다. 목록을 떠나면 조회를 취소하고 담당자 기록을 캐시에서 비운다. */
export function useModeration(path: Path, userId: string) {
  const cache = useQueryClient();
  const [filters, update] = useQueryStates(params, { history: 'push' });
  const { search, state, status } = filters;
  const page = Math.min(100000, Math.max(1, filters.page));
  const list = useQuery({
    queryKey: ['moderation', path, userId, filters],
    // 신고 사유, 관리자 메모, 신고자 정보는 주소에 넣지 않는다.
    queryFn: async ({ signal }) => {
      const endpoint = `/api/v1${path}` as const;
      const query =
        path === '/admin/members'
          ? { page, search: search || undefined, state: state ?? undefined }
          : { page, status: status ?? undefined };
      const result = await apiClient.GET(endpoint, { params: { query }, signal });
      if (result.error)
        throw new ApiError(result.error.message, result.response.status, result.error.code);
      return result.data;
    },
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchInterval: 60_000,
    retry: false,
  });

  // 목록의 권한 검사에서 거절되면 검색란부터 숨기고, 헤더와 다른 화면도 새 권한을 사용하도록 내 정보를 다시 읽는다.
  const denied = list.error instanceof ApiError && [401, 403].includes(list.error.status);
  useEffect(() => {
    if (denied) void cache.invalidateQueries({ queryKey: ['me'] });
  }, [cache, denied]);

  // 마지막 한 건을 처리해 현재 페이지가 사라지면 남은 마지막 페이지로 이동한다. 조회 도중에는 이동하지 않는다.
  const lastPage = Math.max(1, Math.ceil((list.data?.total ?? 0) / pageSize));
  useEffect(() => {
    if (list.isSuccess && page > lastPage) void update({ page: lastPage }, { history: 'replace' });
  }, [lastPage, list.isSuccess, page, update]);

  /** 검색을 다시 제출하면 현재 결과를 새로 읽는다. 다른 조건은 항상 첫 페이지에서 시작한다. */
  function searchMembers(name: string, value: string) {
    const next = { search: name.trim(), state: params.state.parse(value), page: 1 };
    if (page === 1 && next.search === search && next.state === state) void list.refetch();
    else void update(next);
  }

  return {
    list,
    denied,
    page,
    lastPage,
    search,
    state,
    status,
    searchMembers,
    // 상태를 바꾸면 첫 페이지로 이동하며, 이전과 다음 버튼은 나머지 조건을 유지한다.
    selectStatus: (value: string) => update({ status: params.status.parse(value), page: 1 }),
    moveTo: (next: number) => update({ page: next }),
  };
}
