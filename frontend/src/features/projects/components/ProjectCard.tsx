/*
 * features/projects/components 폴더는 공고를 검색하고 조건에 맞는 프로젝트를 비교하거나 저장하는 화면을 모은다.
 * 이 파일은 공고별 일정과 예산, 지원자 수, 추천 이유를 상세 링크와 함께 한 카드에 요약한다.
 */

import { Clock3, UsersRound } from 'lucide-react';
import Link from 'next/link';

import { cn } from '@/lib/utils';
import { formatCurrency } from '@/utils/currency';

import { formatDeadlineInput, isRecruiting } from '../manage/project.format';
import type { Project } from '../project.types';
import { BookmarkButton } from './BookmarkButton';
import { projectStatusLabel } from './ProjectStatusBadge';
const colors: Record<string, string> = {
  개발: 'bg-blue-50 text-blue-700',
  디자인: 'bg-violet-50 text-violet-700',
  기획: 'bg-emerald-50 text-emerald-700',
  마케팅: 'bg-orange-50 text-orange-700',
  '영상·사진': 'bg-rose-50 text-rose-700',
  '번역·글쓰기': 'bg-cyan-50 text-cyan-700',
};

/** 오늘과 마감일 사이의 날짜 차이를 계산해 오늘 마감인지 며칠 남았는지 구분한다. */
function daysLeft(iso: string) {
  /** 한국 시각의 연·월·일만 같은 형식으로 변환해 현재 시각에 따라 남은 날짜가 달라지지 않게 한다. */
  const day = (date: Date) => Date.parse(formatDeadlineInput(date));
  // 두 날짜의 차이는 밀리초다. 하루에 해당하는 24 × 60 × 60 × 1,000으로 나눠 일수로 바꾼다.
  return (day(new Date(iso)) - day(new Date())) / 86400000;
}

/** 모집 중이면 남은 일수를, 예약 공고면 시작일을 표시한다. 나머지는 모집 상태에 맞게 문구를 바꾼다. */
export function ProjectCard({ project: p }: { project: Project }) {
  // 마감된 공고나 마감일을 읽을 수 없는 공고에서는 남은 날짜를 계산하지 않는다.
  const recruiting = isRecruiting(p);
  const left = recruiting ? daysLeft(p.deadline) : null;
  let countdown = p.status === 'OPEN' ? '모집 마감' : projectStatusLabel[p.status];
  if (left !== null) countdown = left === 0 ? '오늘 마감' : 'D-' + left;
  if (p.status === 'SCHEDULED' && p.startsAt)
    countdown =
      '모집 예정 · ' + formatDeadlineInput(new Date(p.startsAt)).slice(5).replace('-', '.') + ' 시작';
  return (
    <article className="panel group relative flex h-full flex-col p-6 transition duration-200 hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md">
      <div className="-mt-1 -mr-2 flex flex-wrap items-center gap-2">
        <span
          className={cn(
            'rounded-md px-2.5 py-1 text-[13px] font-bold',
            colors[p.category] ?? 'bg-slate-100 text-slate-600',
          )}
        >
          {p.category}
        </span>
        <span
          className={cn(
            'mr-auto text-[13px] font-semibold text-slate-500',
            left !== null && left <= 7 && 'text-orange-700',
          )}
        >
          {countdown}
        </span>
        <BookmarkButton project={p} />
      </div>
      <h3 className="mt-3 line-clamp-2 text-[19px] leading-[1.45] font-bold tracking-[-.03em] group-hover:text-primary">
        <Link className="after:absolute after:inset-0 after:rounded-2xl" href={'/projects/' + p.id}>
          {p.title}
        </Link>
      </h3>
      <div className="mt-3 mb-6 flex flex-wrap gap-1.5 text-[13px] font-medium text-slate-600">
        {p.skills.slice(0, 3).map((skill) => (
          <span className="max-w-full truncate rounded-md bg-slate-100 px-2.5 py-1" key={skill}>
            {skill}
          </span>
        ))}
        {p.skills.length > 3 && <span className="px-1 py-1">+{p.skills.length - 3}</span>}
      </div>
      {!!p.recommendationReasons?.length && (
        <p className="mb-4 text-sm leading-6 font-medium text-blue-700">
          {p.recommendationReasons.join(' · ')}
        </p>
      )}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
        <strong className="text-[19px] font-[750] tracking-[-.03em] text-slate-900">
          {formatCurrency(p.budget)}
        </strong>
        <div className="flex items-center gap-1.5 text-[13px] font-medium text-slate-500">
          <Clock3 size={15} />
          {p.duration}일<span className="mx-1 h-3 border-r" />
          <UsersRound size={15} />
          지원 {p.applicationCount}명
        </div>
      </div>
    </article>
  );
}
