/*
 * features/profile/components 폴더는 회원이 공개 프로필을 살펴보고 자신의 정보와 포트폴리오를 관리하는 화면을 모은다.
 * 이 파일은 프리랜서의 경력과 공개 작업, 받은 평가를 보여 주고 직접 의뢰와 계약 전 문의를 시작할 수 있게 한다.
 */

import { Star } from 'lucide-react';

import { InquiryButton } from '@/features/chat/InquiryButton';
import { DirectInviteButton } from '@/features/direct-invitations/DirectInviteButton';
import { ReportButton } from '@/features/moderation/ReportButton';
import { PracticeStart } from '@/features/practice-trades/PracticeStart';
import { formatCurrency } from '@/utils/currency';
import { isDemoRecord } from '@/utils/demo';

import type { Freelancer, FreelancerReview } from '../profile.types';
import { PortfolioLink } from './PortfolioLink';
import { ReviewRating, SkillTags } from './ProfileDetails';
import { ProfileInitial } from './ProfileInitial';

const dateFormat = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul' });

/** 시연용 프로필에서는 하루 8시간을 기준으로 개인 거래 금액을 제안하고, 일반 회원에게는 공고를 골라 의뢰하게 한다. */
export function FreelancerProfile({ person }: { person: Freelancer }) {
  const { profile, reviewsReceived } = person;
  const average = person.averageRating;
  return (
    <article className="space-y-5">
      <section className="panel space-y-5 p-5 sm:p-8">
        <div className="flex items-center gap-4">
          <ProfileInitial name={person.name} id={person.id} image={person.image} />
          <div className="min-w-0">
            <h1 className="text-2xl font-bold wrap-anywhere">{person.name}</h1>
            <ReviewRating count={reviewsReceived.length} average={average} />
          </div>
        </div>
        <p className="text-sm text-slate-600">
          {[
            profile.category,
            profile.yearsExperience != null && '경력 ' + profile.yearsExperience + '년',
            profile.hourlyRate && '시간당 ' + formatCurrency(profile.hourlyRate),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <SkillTags skills={profile.skills} />
        {isDemoRecord(person.id) ? (
          <PracticeStart
            kind="DIRECT"
            amount={Math.min(1_000_000_000, (profile.hourlyRate || 50000) * 8)}
            duration={1}
            targetId={person.id}
            title={person.name + ' 님에게 ' + (profile.category || '프로젝트') + ' 의뢰'}
          />
        ) : (
          <DirectInviteButton freelancerId={person.id} />
        )}
        <div className="flex flex-wrap items-center gap-4">
          <InquiryButton target={{ freelancerId: person.id }} />
          <ReportButton targetId={person.id} />
        </div>
        <p className="leading-7 whitespace-pre-wrap text-slate-700">
          {profile.bio || '아직 자기소개를 작성하지 않았습니다.'}
        </p>
        {profile.career && (
          <div className="border-t pt-5">
            <h2 className="mb-3 text-lg font-bold">경력</h2>
            <p className="leading-7 whitespace-pre-wrap text-slate-700">{profile.career}</p>
          </div>
        )}
      </section>
      <section className="panel p-5 sm:p-8">
        <h2 className="text-xl font-bold">
          포트폴리오 <span className="text-primary">{profile.portfolio.length}</span>
        </h2>
        {!profile.portfolio.length && (
          <p className="mt-4 text-sm text-slate-600">공개한 작업이 없습니다.</p>
        )}
        <ul className="divide-y">
          {profile.portfolio.map((work) => (
            <li key={work.id} className="py-4 last:pb-0">
              <PortfolioLink work={work} />
            </li>
          ))}
        </ul>
      </section>
      <Reviews reviews={reviewsReceived} />
    </article>
  );
}

/** 받은 후기를 한국 시각의 작성일과 함께 나열한다. 태그가 없는 기존 후기에도 별점과 본문을 표시한다. */
export function Reviews({
  reviews,
  title = '의뢰인 리뷰',
}: {
  reviews: FreelancerReview[];
  title?: string;
}) {
  return (
    <section id="reviews" className="panel scroll-mt-24 p-5 sm:p-8">
      <h2 className="text-xl font-bold">
        {title} <span className="text-primary">{reviews.length}</span>
      </h2>
      {!reviews.length && (
        <p className="mt-4 text-sm text-slate-600">완료된 프로젝트의 리뷰가 아직 없습니다.</p>
      )}
      <ul className="divide-y">
        {reviews.map(({ id, rating, comment, createdAt, tags }) => (
          <li key={id} className="py-5 last:pb-0">
            <div className="mb-2 flex items-center gap-2 text-sm">
              <Star className="fill-amber-400 text-amber-400" size={16} aria-hidden />
              <strong>{rating}점</strong>
              <time className="text-slate-500" dateTime={createdAt}>
                {dateFormat.format(new Date(createdAt))}
              </time>
            </div>
            <p className="leading-7 whitespace-pre-wrap text-slate-700">{comment}</p>
            {!!tags?.length && <p className="mt-2 text-sm text-blue-700">{tags.join(' · ')}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
