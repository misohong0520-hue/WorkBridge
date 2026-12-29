/*
 * features/estimates 폴더는 공고 초안의 작업 범위 확인부터 견적 분석과 예산 반영까지 담당한다.
 * 이 파일은 공고별 작업 범위와 분석 결과, 이력을 요청한다. 견적 번호로 상세 조회와 예산 반영을 요청한다.
 */

import type { components } from '@/generated/api';
import { api } from '@/lib/api';

type Estimate = components['schemas']['Estimate'];
export type SavedEstimate = components['schemas']['SavedEstimate'];
export type EstimateScope = components['schemas']['EstimateScope'];

export type WorkItem = EstimateScope['work'][number];

/** 저장된 초안에서 인식된 작업 목록과 그 목록을 만든 초안 버전을 함께 받는다. */
export function getScope(id: string) {
  return api<EstimateScope>('/projects/' + id + '/estimate-scope');
}

/** 검토한 초안 버전과 선택한 작업별 수량·단위를 보내 항목별 견적을 받는다. */
export function analyzeDraft(id: string, version: number, work: WorkItem[]) {
  return api<Estimate>('/projects/' + id + '/estimates', {
    method: 'POST',
    body: JSON.stringify({ version, work }),
  });
}

/** 사용자가 고른 견적의 합계를 초안에 적용하고 변경된 예산과 새 버전을 받는다. */
export function applyEstimate(id: string) {
  return api<{ budget: number; version: number }>('/estimates/' + id + '/apply', { method: 'POST' });
}

/** 직전 목록의 마지막 번호가 있으면 그다음 10건을 읽는다. */
export function getEstimateHistory(projectId: string, cursor: string | null) {
  const query = cursor ? '?cursor=' + encodeURIComponent(cursor) : '';
  return api<components['schemas']['EstimateHistory']>(
    '/projects/' + encodeURIComponent(projectId) + '/estimates' + query,
  );
}

/** 사용자가 고른 견적만 상세 조회한다. 다른 회원의 견적이나 삭제된 초안은 열 수 없다. */
export function getEstimate(id: string) {
  return api<SavedEstimate>('/estimates/' + encodeURIComponent(id));
}
