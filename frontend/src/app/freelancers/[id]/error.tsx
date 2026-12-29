'use client';

/*
 * freelancers/[id]는 URL의 ID에 해당하는 프로필과 로딩, 오류, 찾을 수 없는 경우의 화면을 모은다.
 * 프로필 조회 중 일시적인 오류가 발생할 때 사용하는 오류 경계다.
 */

import { ErrorMessage } from '@/components/common/ErrorMessage';

/** Next.js가 전달한 reset을 재시도 버튼에 연결해 같은 페이지에서 조회를 다시 시작하게 한다. */
export default function ProfileError({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-4xl px-5 py-10">
      <ErrorMessage message="프로필을 불러오지 못했습니다." onRetry={reset} />
    </main>
  );
}
