/*
 * features/projects/manage 폴더는 공고의 작성과 수정부터 게시, 지원 현황 확인과 모집 마감까지 담당한다.
 * 이 파일은 공고 상세 조회와 공고 변경 후 관련 목록을 다시 불러오는 작업을 한곳에 모은다.
 */

import { type QueryClient, useQuery } from '@tanstack/react-query';

import { getProject } from './project.api';

/** 공고와 방문자별로 상세 정보를 구분해 보관한다. 조회가 실패하면 자동으로 재시도하지 않고 화면에 오류를 넘긴다. */
export function useProject(projectId: string, userId?: string) {
  return useQuery({
    queryKey: ['projects', 'detail', projectId, userId],
    // 선택한 공고 ID가 바뀌면 이전 상세 요청을 취소할 수 있도록 신호를 전달한다.
    queryFn: ({ signal }) => getProject(projectId, signal),
    retry: false,
  });
}

/** 공고가 바뀌면 북마크와 추천뿐 아니라 지원·계약 목록에도 이전 상태가 남을 수 있어 다섯 조회 그룹의 갱신을 요청한다. */
export function refreshProjects(queryClient: QueryClient) {
  for (const key of ['projects', 'bookmarks', 'applications', 'contracts', 'recommendations']) {
    // 키가 이 이름으로 시작하는 조회 결과를 오래된 것으로 표시한다. 화면에서 사용 중이면 다시 불러오되 완료를 기다리지 않는다.
    void queryClient.invalidateQueries({ queryKey: [key] });
  }
}
