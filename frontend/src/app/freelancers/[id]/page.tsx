/*
 * freelancers/[id]는 URL의 ID에 해당하는 프로필과 로딩, 오류, 찾을 수 없는 경우의 화면을 모은다.
 * 서버에서 공개 프로필을 불러와 소개, 작업물, 평판과 의뢰 기능을 연결한다.
 */

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { FreelancerProfile } from '@/features/profile/components/FreelancerProfile';
import { getFreelancer } from '@/features/profile/profile.api';
import { ApiError } from '@/lib/api';

export const metadata = { title: '프리랜서 프로필' };

/** 잘못된 형식의 ID는 바로 걸러내고 올바른 형식이면 서버에서 공개 프로필을 조회한다. */
export default async function FreelancerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) notFound();
  const freelancer = await getFreelancer(id).catch((error: unknown) => {
    // notFound()는 이 폴더의 not-found.tsx를 보여 준다. 다른 오류는 다시 던져 error.tsx의 재시도 버튼을 사용할 수 있게 한다.
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  return (
    <main className="mx-auto max-w-4xl px-5 py-10">
      <Link
        href="/freelancers"
        className="hover:text-primary mb-6 inline-flex items-center gap-2 text-sm font-medium text-slate-600"
      >
        <ArrowLeft aria-hidden size={16} /> 프리랜서 목록
      </Link>
      <FreelancerProfile person={freelancer} />
    </main>
  );
}
