/*
 * features/projects/hooks 폴더는 공고 탐색 화면의 URL과 목록 조회 조건을 동기화한다.
 * 이 파일은 검색과 정렬 조건을 URL에 남기고 공고 목록을 한 번에 10건씩 가져온다.
 */

import { useQuery } from '@tanstack/react-query';
import { parseAsInteger, parseAsString, parseAsStringLiteral, useQueryStates } from 'nuqs';

import { apiClient, ApiError } from '@/lib/api';

const text = parseAsString.withDefault('');
export const statusOptions = ['OPEN', 'SCHEDULED', 'CLOSED', 'ALL'] as const;
// 주소창에서 읽은 값은 문자열이다. 허용된 상태와 정렬 값인지 검사하고 페이지는 숫자로 바꾼다. 값이 없으면 기본값을 쓴다.
const params = {
  search: text,
  category: text,
  skill: text,
  minBudget: text,
  maxBudget: text,
  status: parseAsStringLiteral(statusOptions).withDefault('OPEN'),
  deadlineFrom: text,
  deadlineTo: text,
  sort: parseAsStringLiteral(['latest', 'deadline', 'budget'] as const).withDefault('latest'),
  page: parseAsInteger.withDefault(1),
};
export const PAGE_SIZE = 10;

/** 회원과 검색 조건을 조회 키에 넣어 북마크 표시가 다른 계정의 결과와 섞이지 않도록 한다. 조건 변경 함수와 조회 상태를 함께 돌려준다. */
export function useProjects(userId?: string) {
  // 조건을 바꿀 때마다 브라우저 방문 기록을 추가해 뒤로 가기로 이전 필터와 페이지까지 되살릴 수 있다.
  const [filters, update] = useQueryStates(params, { history: 'push' });
  // 비어 있는 날짜와 예산은 요청에서 생략하고, 직접 입력한 예산 0원은 숫자로 변환해 보낸다.
  const query = {
    ...filters,
    pageSize: PAGE_SIZE,
    deadlineFrom: filters.deadlineFrom || undefined,
    deadlineTo: filters.deadlineTo || undefined,
    minBudget: filters.minBudget ? Number(filters.minBudget) : undefined,
    maxBudget: filters.maxBudget ? Number(filters.maxBudget) : undefined,
  };
  const projects = useQuery({
    queryKey: ['projects', 'search', userId, filters],
    // 주소에서 만든 조건으로 목록을 요청한다. 입력이 빠르게 바뀌면 이전 검색을 취소할 수 있게 한다.
    queryFn: async ({ signal }) => {
      const { data, error, response } = await apiClient.GET('/api/v1/projects', {
        params: { query },
        signal,
      });
      // 응답에 담긴 오류를 예외로 바꿔 조회 훅이 실패 상태와 재시도를 관리할 수 있게 한다.
      if (error) throw new ApiError(error.message, response.status, error.code);
      return data;
    },
  });
  return { filters, update, projects };
}
