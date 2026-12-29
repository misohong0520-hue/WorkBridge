/*
 * features/profile/components 폴더는 회원이 공개 프로필을 살펴보고 자신의 정보와 포트폴리오를 관리하는 화면을 모은다.
 * 이 파일은 검색 카드와 프로필 상세에서 별점과 보유 기술을 일관된 형식으로 표시한다.
 */

import { Star } from 'lucide-react';

/** 별점 평균은 소수 첫째 자리까지 표시한다. 평균이 없으면 평가가 아직 없다는 문구를 보여 준다. */
export function ReviewRating({ count, average }: { count: number; average: number | null }) {
  if (average === null) return <p className="mt-1 text-sm text-slate-500">아직 리뷰가 없습니다</p>;
  return (
    <p className="mt-1 flex flex-wrap items-center gap-1 text-sm text-slate-600">
      <Star size={16} className="fill-amber-400 text-amber-400" aria-hidden />
      <span className="sr-only">평균 별점 </span>
      <strong className="mr-1 text-slate-900">{average.toFixed(1)}</strong> 리뷰 {count}개
    </p>
  );
}

/** 지정한 개수만큼 기술을 표시하고 나머지 개수를 덧붙인다. 제한을 생략하면 모든 기술을 보여 준다. */
export function SkillTags({ skills, limit = skills.length }: { skills: string[]; limit?: number }) {
  if (!skills.length) return null;
  return (
    <ul aria-label="보유 기술" className="flex flex-wrap gap-2 text-sm font-medium">
      {skills.slice(0, limit).map((skill, index) => (
        <li key={`${skill}-${index}`} className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-slate-700">
          {skill}
        </li>
      ))}
      {skills.length > limit && <li className="px-1 py-1.5 text-slate-600">+{skills.length - limit}</li>}
    </ul>
  );
}
