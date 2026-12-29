/*
 * features/estimates 폴더는 공고 초안의 작업 범위 확인부터 견적 분석과 예산 반영까지 담당한다.
 * 이 파일은 프로젝트 버전으로 작업 범위와 분석 결과를 요청하고 선택한 견적 ID로 예산 반영을 요청한다.
 */

import type { components } from '@/generated/api';
import { api } from '@/lib/api';

type Estimate = components['schemas']['Estimate'];

export type WorkItem = { name: string; quantity: number; unit: string };

/** 저장된 초안에서 인식된 작업 목록과 그 목록을 만든 초안 버전을 함께 받는다. */
export function getScope(id: string) {
  return api<{ version: number; work: WorkItem[] }>('/projects/' + id + '/estimate-scope');
}

/** 검토한 초안 버전과 선택한 작업별 수량·단위를 보내 항목별 견적을 받는다. */
export function analyzeDraft(id: string, version: number, work?: WorkItem[]) {
  return api<Estimate>('/projects/' + id + '/estimates', {
    method: 'POST',
    body: JSON.stringify({ version, work }),
  });
}

/** 사용자가 고른 견적의 합계를 초안에 적용하고 변경된 예산과 새 버전을 받는다. */
export function applyEstimate(id: string) {
  return api<{ budget: number; version: number }>('/estimates/' + id + '/apply', { method: 'POST' });
}
