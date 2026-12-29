/*
 * features/projects/manage 폴더는 공고의 작성과 수정부터 게시, 지원 현황 확인과 모집 마감까지 담당한다.
 * 이 파일은 공고 상세와 내 공고 목록을 조회하고 초안 생성부터 게시·마감·삭제까지의 변경 요청을 보낸다.
 */

import type { Project } from '@/features/projects/project.types';
import { api } from '@/lib/api';

export type ProjectInput = Pick<
  Project,
  | 'title'
  | 'category'
  | 'skills'
  | 'description'
  | 'budget'
  | 'duration'
  | 'deadline'
  | 'startsAt'
  | 'minExperienceYears'
  | 'estimatedHours'
>;

/** ID 길이와 허용 문자를 먼저 검사한 뒤 상세 정보를 요청한다. 화면 이동 시 요청을 취소할 수 있도록 신호도 전달한다. */
export function getProject(id: string, signal: AbortSignal) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw new Error('잘못된 프로젝트 주소입니다.');
  return api<Project>(`/projects/${id}`, { signal });
}

/** 현재 로그인한 회원이 작성한 초안과 공고 목록을 요청한다. */
export function getMyProjects(signal: AbortSignal) {
  return api<Project[]>('/me/projects', { signal });
}

/** 작성한 조건을 새 초안으로 저장하고 이후 수정과 게시에 사용할 공고 ID가 담긴 응답을 받는다. */
export function createProject(project: ProjectInput) {
  return api<Project>('/projects', { method: 'POST', body: JSON.stringify(project) });
}

/** 서버에서 다른 편집과의 충돌을 확인할 수 있도록 입력값과 함께 수정의 기준이 된 버전을 보낸다. */
export function updateProject(id: string, version: number, input: ProjectInput) {
  return api<Project>(`/projects/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ ...input, version }),
  });
}

/** 저장한 공고의 게시를 요청하고 시작일에 따라 결정된 모집 상태를 돌려받는다. */
export function publishProject(id: string) {
  return api<Project>(`/projects/${id}/publish`, { method: 'POST' });
}

/** 작성자가 선택한 공고의 모집 마감을 요청하고 처리된 공고를 돌려받는다. */
export function closeProject(id: string) {
  return api<Project>(`/projects/${id}/close`, { method: 'POST' });
}

/** 공고를 목록에서 제외하도록 삭제를 요청하고 처리된 공고의 ID를 받는다. */
export function deleteProject(id: string) {
  return api<{ id: string }>(`/projects/${id}`, { method: 'DELETE' });
}
