/*
 * features/projects/components 폴더는 공고를 검색하고 조건에 맞는 프로젝트를 비교하거나 저장하는 화면을 모은다.
 * 이 파일은 공고의 각 상태에 쓸 한국어 이름과 색상을 한곳에 정의한다.
 */

import { cva } from 'class-variance-authority';

import type { Project } from '@/features/projects/project.types';

// 새 상태의 이름이 빠지면 타입 검사에서 찾을 수 있도록 모든 API 상태에 대응하는 이름을 지정한다.
export const projectStatusLabel = {
  DRAFT: '작성 중',
  SCHEDULED: '모집 예정',
  CANCELLED: '취소',
  REFUNDED: '환불 완료',
  OPEN: '모집 중',
  MATCHED: '계약 준비',
  IN_PROGRESS: '진행 중',
  COMPLETED: '완료',
  CLOSED: '모집 마감',
} satisfies Record<Project['status'], string>;

// cva에 공통 모양과 상태별 색을 나눠 등록한다. 아래에서 status 하나를 넘기면 둘을 합친 CSS 클래스 문자열을 받는다.
const statusStyle = cva(
  'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold',
  {
    variants: {
      status: {
        DRAFT: 'bg-slate-100 text-slate-700',
        SCHEDULED: 'bg-sky-50 text-sky-700',
        CANCELLED: 'bg-slate-100 text-slate-600',
        REFUNDED: 'bg-amber-50 text-amber-800',
        OPEN: 'bg-emerald-50 text-emerald-700',
        MATCHED: 'bg-violet-50 text-violet-700',
        IN_PROGRESS: 'bg-blue-50 text-blue-700',
        COMPLETED: 'bg-teal-50 text-teal-700',
        CLOSED: 'bg-slate-100 text-slate-600',
      },
    },
  },
);

/** 공고 상태에 맞는 색상과 이름을 함께 표시해 색을 구분하기 어려워도 진행 단계를 읽을 수 있게 한다. */
export function ProjectStatusBadge({ status }: { status: Project['status'] }) {
  return (
    <span className={statusStyle({ status })}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {projectStatusLabel[status]}
    </span>
  );
}
