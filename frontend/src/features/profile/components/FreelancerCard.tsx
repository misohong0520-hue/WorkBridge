/*
 * features/profile/components 폴더는 회원이 공개 프로필을 살펴보고 자신의 정보와 포트폴리오를 관리하는 화면을 모은다.
 * 이 파일은 검색 결과 한 건을 공개 프로필로 연결되는 카드로 만든다.
 */

import { ArrowUpRight, FolderOpen } from 'lucide-react';
import Link from 'next/link';

import type { FreelancerSummary } from '../profile.types';
import { ReviewRating, SkillTags } from './ProfileDetails';
import { ProfileInitial } from './ProfileInitial';

/** 평점과 포트폴리오 개수를 함께 보여 준다. 목록에서 비교하기 쉽도록 소개는 두 줄까지, 기술은 네 개까지 표시한다. */
export function FreelancerCard({ person }: { person: FreelancerSummary }) {
  return (
    <Link
      href={`/freelancers/${person.id}`}
      className="panel group flex min-w-0 flex-col gap-4 p-5 transition hover:border-blue-300 hover:shadow-md sm:p-6"
    >
      <div className="flex items-center gap-3">
        <ProfileInitial name={person.name} image={person.image} id={person.id} />
        <div className="min-w-0">
          <h3 className="text-lg font-bold wrap-anywhere group-hover:text-primary">{person.name}</h3>
          <ReviewRating count={person.reviewCount} average={person.averageRating} />
        </div>
      </div>
      <p className="line-clamp-2 text-[15px] leading-6 text-slate-600">
        {person.bio || '아직 자기소개를 작성하지 않았습니다.'}
      </p>
      <SkillTags skills={person.skills} limit={4} />
      <div className="mt-auto flex items-center justify-between gap-2 border-t pt-4 text-sm">
        <span className="flex items-center gap-1.5 text-slate-600">
          <FolderOpen size={16} aria-hidden /> 포트폴리오 {person.portfolioCount}
        </span>
        <span className="flex items-center gap-1 font-semibold text-primary">
          프로필 보기 <ArrowUpRight size={16} aria-hidden />
        </span>
      </div>
    </Link>
  );
}
