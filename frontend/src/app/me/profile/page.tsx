/*
 * app/me는 로그인한 회원 본인의 활동과 거래 내역을 확인하는 경로를 모은다.
 * 이름과 소개, 활동 정보와 작업물을 본인이 편집하는 페이지다.
 */

import { MyProfile } from '@/features/profile/components/MyProfile';

/** 내 프로필 제목과 영역을 배치하고 기존 값 조회와 저장 처리를 MyProfile에 연결한다. */
export default function ProfilePage() {
  return (
    <main className="mx-auto max-w-4xl px-5 py-10">
      <h1 className="mb-6 text-3xl font-bold tracking-tight">내 프로필</h1>
      <MyProfile />
    </main>
  );
}
