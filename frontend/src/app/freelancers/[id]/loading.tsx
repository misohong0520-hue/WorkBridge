/*
 * freelancers/[id]는 URL의 ID에 해당하는 프로필과 로딩, 오류, 찾을 수 없는 경우의 화면을 모은다.
 * 서버가 프리랜서 공개 정보를 불러오는 동안 표시할 화면이다.
 */

import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';

/** 상세 페이지와 같은 폭의 영역에 공통 로딩 표시를 배치해 응답 대기 상태를 알린다. */
export default function ProfileLoading() {
  return (
    <main className="mx-auto max-w-4xl px-5 py-10">
      <LoadingSkeleton />
    </main>
  );
}
