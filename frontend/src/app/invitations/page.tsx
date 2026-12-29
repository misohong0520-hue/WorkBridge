/*
 * app은 Next.js의 URL 구조를 정의하고 각 주소를 기능별 화면에 연결한다.
 * 직접 보낸 의뢰와 받은 의뢰를 확인하는 진입점이다.
 */

import { InvitationList } from '@/features/invitations/InvitationList';

export const metadata = { title: '직접 의뢰' };

/** 상단에 의뢰 처리 방법을 안내하고 회원별 목록과 응답 버튼은 InvitationList에 맡긴다. */
export default function InvitationsPage() {
  return (
    <main className="mx-auto max-w-4xl px-5 py-10">
      <h1 className="text-3xl font-bold tracking-tight">직접 의뢰</h1>
      <p className="mt-2 mb-7 text-sm leading-6 text-slate-600">
        보낸 의뢰와 받은 의뢰를 확인하세요. 수락 후 계약 조건을 협의하고 양쪽이 서명하면 결제할 수
        있습니다.
      </p>
      <InvitationList />
    </main>
  );
}
