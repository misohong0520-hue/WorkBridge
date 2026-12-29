/*
 * app/clients는 주소에 담긴 의뢰인 ID로 공개 정보를 보여준다.
 * 의뢰인의 회사와 소개, 평점과 받은 후기를 한 페이지에서 제공한다.
 */

import Link from 'next/link';
import { notFound } from 'next/navigation';

import { ReportButton } from '@/features/moderation/ReportButton';
import { Reviews } from '@/features/profile/components/FreelancerProfile';
import { ReviewRating } from '@/features/profile/components/ProfileDetails';
import { ProfileInitial } from '@/features/profile/components/ProfileInitial';
import type { components } from '@/generated/api';
import { api, ApiError } from '@/lib/api';

export const metadata = { title: '의뢰인 프로필' };

/** ID 형식을 먼저 검사해 공개 정보를 요청한다. 없는 회원은 찾기 실패 화면으로 보내고 다른 오류는 상위로 전달한다. */
export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) notFound();
  const person = await api<components['schemas']['ClientProfile']>(
    '/clients/' + encodeURIComponent(id),
  ).catch((error: unknown) => {
    // 프로필이 없다는 응답만 ‘찾을 수 없음’으로 바꾼다. 일시적인 서버 장애를 회원이 사라진 것처럼 표시하지 않는다.
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const { profile } = person;
  return (
    <main className="mx-auto max-w-4xl space-y-5 px-5 py-10">
      <Link href="/projects" className="text-sm font-medium text-blue-700">
        프로젝트 둘러보기
      </Link>
      <section className="panel space-y-5 p-5 sm:p-8">
        <div className="flex items-center gap-4">
          <ProfileInitial name={person.name} id={person.id} image={person.image} />
          <div className="min-w-0">
            <span className="text-xs font-bold text-primary">의뢰인</span>
            <h1 className="text-2xl font-bold">{person.name}</h1>
            <ReviewRating count={person.reviewCount} average={person.averageRating} />
          </div>
        </div>
        <p className="text-sm text-slate-600">
          {[profile.companyName, profile.industry].filter(Boolean).join(' · ')}
        </p>
        <p className="leading-7 whitespace-pre-wrap text-slate-700">
          {profile.bio || '아직 소개를 작성하지 않았습니다.'}
        </p>
        {profile.website?.startsWith('https://') && (
          <a
            className="block text-sm break-all text-blue-700 underline"
            target="_blank"
            href={profile.website}
            rel="noreferrer"
          >
            {profile.website}
          </a>
        )}
        <ReportButton targetId={id} />
      </section>
      <Reviews title="프리랜서 리뷰" reviews={person.reviewsReceived} />
    </main>
  );
}
