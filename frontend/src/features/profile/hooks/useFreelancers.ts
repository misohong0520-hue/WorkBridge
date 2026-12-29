/*
 * features/profile/hooks 폴더는 프리랜서 검색과 내 프로필 변경을 서버 데이터 캐시와 연결한다.
 * 이 파일은 검색어와 보유 기술, 페이지 번호를 URL에서 읽어 해당 조건의 검색 결과를 가져온다.
 */

import { useQuery } from '@tanstack/react-query';
import { parseAsInteger, parseAsString, useQueryStates } from 'nuqs';

import { getFreelancers } from '../profile.api';

const query = {
  search: parseAsString.withDefault(''),
  skill: parseAsString.withDefault(''),
  page: parseAsInteger.withDefault(1),
};

/** 바뀐 검색 조건을 브라우저 방문 기록에 남기고 조건별로 결과를 따로 보관해 뒤로 가기 시 이전 검색을 복원한다. */
export function useFreelancers() {
  const [filters, update] = useQueryStates(query, { history: 'push' });
  const results = useQuery({
    queryKey: ['freelancers', filters],
    // 조건이 바뀌어 이전 요청이 취소되면 진행 중인 통신도 멈출 수 있도록 신호를 넘긴다.
    queryFn: ({ signal }) => getFreelancers(filters, signal),
  });
  return { filters, update, results };
}
