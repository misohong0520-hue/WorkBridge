/*
 * app은 Next.js의 URL 구조를 정의하고 각 주소를 기능별 화면에 연결한다.
 * 사이트 첫 화면에 프로젝트 탐색을 연결한다. /projects도 같은 화면을 사용한다.
 */

import { Suspense } from 'react';

import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { ExploreProjects } from '@/features/projects/components/ExploreProjects';

/** 주소의 검색 조건을 읽는 ExploreProjects를 감싸고 준비 중에는 공통 로딩 표시를 보여준다. */
export default function Home() {
  return (
    <Suspense fallback={<LoadingSkeleton />}>
      <ExploreProjects />
    </Suspense>
  );
}
