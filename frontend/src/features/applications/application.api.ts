/*
 * features/applications 폴더는 지원서 제출과 공고별 심사, 지원 결과 확인을 담당한다.
 * 이 파일은 공고 ID로 보내는 등록·조회 요청과 지원서 ID로 보내는 결정 요청을 구분한다.
 */

import type { Application } from '@/features/projects/project.types';
import { api } from '@/lib/api';

export type ApplicationInput = Pick<Application, 'amount' | 'duration' | 'message'>;

/** 공고에 제안 금액과 기간, 본문을 제출하고 서버가 만든 지원서를 돌려준다. */
export function createApplication(projectId: string, input: ApplicationInput) {
  return api<Application>(`/projects/${projectId}/applications`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** 한 공고에 접수된 지원서를 요청한다. 화면이 바뀌면 전달받은 신호로 조회를 취소할 수 있다. */
export function getApplicants(projectId: string, signal: AbortSignal) {
  return api<Application[]>(`/projects/${projectId}/applications`, { signal });
}

/** 로그인한 회원이 여러 공고에 제출한 지원서를 한 번에 가져온다. */
export function getMyApplications(signal: AbortSignal) {
  return api<Application[]>('/me/applications', { signal });
}

/** 지원서를 수락하고 협상 화면을 여는 데 쓸 계약 ID를 받는다. */
export function acceptApplication(id: string) {
  return api<{ contractId: string }>(`/applications/${id}/accept`, { method: 'POST' });
}

/** 선택한 지원서에 거절 사유를 함께 전송하고 결정이 반영된 지원서를 받는다. */
export function rejectApplication(id: string, reason: string) {
  return api<Application>(`/applications/${id}/reject`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}
