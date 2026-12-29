/*
 * app은 Next.js의 URL 구조를 정의하고 각 주소를 기능별 화면에 연결한다.
 * 가입한 사용자가 첫 활동을 정하고 이전 화면으로 복귀할 때 사용하는 페이지다.
 */

import { Suspense } from 'react';

import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { Onboarding } from '@/features/auth/Onboarding';
export const metadata = { title: '시작하기' };

/** 초기 화면에서 주소의 복귀 정보를 읽는 동안 로딩 표시를 보여주고 준비되면 Onboarding을 표시한다. */
export default function Page() {
  return (
    <Suspense fallback={<LoadingSkeleton />}>
      <Onboarding />
    </Suspense>
  );
}
