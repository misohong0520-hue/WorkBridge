/*
 * app은 Next.js의 URL 구조를 정의하고 각 주소를 기능별 화면에 연결한다.
 * 이메일이나 Google 계정으로 가입한 사용자가 로그인하는 페이지다.
 */

import { Suspense } from 'react';

import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { AuthForm } from '@/features/auth/AuthForm';
export const metadata = { title: '로그인' };

/** 공용 인증 폼을 로그인 모드로 열고 URL에서 복귀 정보나 오류를 읽는 동안 로딩 표시를 제공한다. */
export default function Page() {
  return (
    <Suspense fallback={<LoadingSkeleton />}>
      <AuthForm />
    </Suspense>
  );
}
