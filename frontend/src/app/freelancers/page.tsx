/*
 * app/freelancers는 프리랜서 찾기와 개인별 공개 프로필 경로를 구성한다.
 * 검색어와 분야 등 조건으로 프리랜서를 탐색하는 화면의 시작점이다.
 */

import { Suspense } from 'react';

import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { FreelancerSearch } from '@/features/profile/components/FreelancerSearch';

export const metadata = { title: '프리랜서 찾기' };

/** 제목과 안내를 먼저 보여주고 주소의 검색 조건이 준비될 때까지 검색 영역만 로딩 표시로 대체한다. */
export default function FreelancersPage() {
  return (
    <main className="wrap py-7 sm:py-10">
      <h1 className="text-3xl font-bold tracking-tight">프리랜서 찾기</h1>
      <p className="mt-2 mb-6 leading-6 text-slate-600">
        필요한 기술로 검색하고 경력과 대표 작업, 의뢰인 후기를 살펴보세요.
      </p>
      <Suspense fallback={<LoadingSkeleton />}>
        <FreelancerSearch />
      </Suspense>
    </main>
  );
}
