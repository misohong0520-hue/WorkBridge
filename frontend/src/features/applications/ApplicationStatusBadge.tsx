/*
 * features/applications 폴더는 지원서 제출과 공고별 심사, 지원 결과 확인을 담당한다.
 * 이 파일은 지원자와 의뢰인이 같은 의미와 색으로 지원 상태를 읽도록 표시 규칙을 공유한다.
 */

import type { Application } from '@/features/projects/project.types';

const applicationStatus = {
  PENDING: { label: '검토 중', style: 'bg-blue-50 text-blue-700' },
  ACCEPTED: { label: '수락', style: 'bg-emerald-50 text-emerald-700' },
  REJECTED: { label: '미선정', style: 'bg-slate-100 text-slate-700' },
};

/** 지원서의 상태 코드에 맞는 글자와 색을 고른다. 거절된 지원서는 화면에 ‘미선정’으로 표시한다. */
export function ApplicationStatusBadge({ status }: { status: Application['status'] }) {
  const { label, style } = applicationStatus[status];
  return <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${style}`}>{label}</span>;
}
