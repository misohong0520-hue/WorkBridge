/*
 * app은 Next.js의 URL 구조를 정의하고 각 주소를 기능별 화면에 연결한다.
 * 새 회원이 이메일 또는 Google 계정으로 가입하는 진입점이다.
 */

import { Suspense } from 'react';

import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { AuthForm } from '@/features/auth/AuthForm';
export const metadata = { title: '회원가입' };

/** 같은 인증 폼에 가입 옵션을 지정하고 URL 정보를 처리할 때까지 로딩 표시를 보여준다. */
export default function Page() {
  return (
    <Suspense fallback={<LoadingSkeleton />}>
      <AuthForm signup />
    </Suspense>
  );
}
