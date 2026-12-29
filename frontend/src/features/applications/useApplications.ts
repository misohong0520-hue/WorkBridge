/*
 * features/applications 폴더는 지원서 제출과 공고별 심사, 지원 결과 확인을 담당한다.
 * 이 파일은 내 지원 내역과 공고에 접수된 지원서를 서로 다른 키로 캐시한다.
 */

import { useQuery } from '@tanstack/react-query';

import { getApplicants, getMyApplications } from './application.api';

/** 현재 회원의 지원서를 조회한다. 계정이 바뀌어도 이전 회원의 내역을 재사용하지 않도록 ID를 키에 넣는다. */
export function useMyApplications(userId: string) {
  return useQuery({
    // queryKey는 브라우저에 잠시 저장해 둔 조회 결과를 찾는 이름이고, queryFn은 실제로 서버에서 읽는 함수다.
    queryKey: ['applications', 'mine', userId],
    // 내 지원 내역은 서버가 세션으로 구분하므로 회원 ID를 요청 인자로 보내지 않는다.
    queryFn: ({ signal }) => getMyApplications(signal),
  });
}

/** 공고와 조회자 ID별로 지원자 목록을 구분하고 요청을 취소할 신호를 API에 전달한다. */
export function useApplicants(projectId: string, userId: string) {
  return useQuery({
    queryKey: ['applications', 'applicants', projectId, userId],
    // 지원자 목록은 공고에 따라 달라져 해당 공고 번호를 요청에 포함한다.
    queryFn: ({ signal }) => getApplicants(projectId, signal),
  });
}
