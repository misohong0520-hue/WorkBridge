'use client';

/*
 * features/profile/components 폴더는 회원이 공개 프로필을 살펴보고 자신의 정보와 포트폴리오를 관리하는 화면을 모은다.
 * 이 파일은 공고나 지원서를 작성하던 화면을 유지하면서 필수 프로필 정보를 보완하도록 돕는다.
 */

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { Button } from '@/components/ui/button';
import { type ActivityRole, missingForRole } from '@/features/auth/roles';
import { useMe } from '@/features/auth/useMe';

import { MissingProfileFields } from './MissingProfileFields';
import { MyProfile } from './MyProfile';

/** 현재 활동에 필요한 프로필 편집 화면을 대화 상자로 열고, 화면에서 사라질 때 대화 상자도 닫는다. */
function ProfileDialog({ onClose, role }: { onClose: () => void; role: ActivityRole }) {
  const dialog = useRef<HTMLDialogElement>(null);
  // 화면에 dialog가 생긴 뒤 브라우저의 모달 기능을 연다. 닫을 때는 처음 열었던 요소를 그대로 사용한다.
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  // createPortal로 프로필 폼을 document.body 아래에 두어 HTML에서 두 폼이 겹치지 않게 한다.
  // React의 제출 이벤트는 여전히 상위 컴포넌트로 전달될 수 있어 아래 onSubmit에서 전파를 멈춘다.
  return createPortal(
    <dialog
      ref={dialog}
      aria-label="필수 프로필 작성"
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl overflow-auto rounded-2xl bg-slate-50 px-4 pb-6 text-slate-900 shadow-xl backdrop:bg-slate-950/40"
      onSubmit={(e) => e.stopPropagation()}
      onCancel={onClose}
    >
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 bg-slate-50 py-4">
        <h2 className="text-lg font-bold">필수 프로필 작성</h2>
        <Button type="button" variant="outline" size="sm" onClick={onClose}>
          작성으로 돌아가기
        </Button>
      </div>
      <MyProfile activity={role} />
    </dialog>,
    document.body,
  );
}

/** 필수 정보가 부족할 때 보완 버튼을 표시한다. 저장 후 누락 항목이 사라져도 사용자가 닫을 때까지 편집 창을 유지한다. */
export function ProfileReminder({ role }: { role: ActivityRole }) {
  const { data: me } = useMe();
  const [open, setOpen] = useState(false);
  if (!me?.profile) return null;
  return (
    <>
      {missingForRole(me, role).length > 0 && (
        <div className="mb-4 rounded-xl bg-amber-50 p-4">
          <MissingProfileFields me={me} role={role} />
          <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
            프로필 보완하기
          </Button>
        </div>
      )}
      {open && <ProfileDialog role={role} onClose={() => setOpen(false)} />}
    </>
  );
}
