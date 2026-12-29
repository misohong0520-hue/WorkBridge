'use client';

/*
 * features/notifications 폴더는 실시간 알림 수신과 알림함 조회, 개별·일괄 읽음 처리를 담당한다.
 * 이 파일은 로그인한 회원에게 알림함 링크와 읽지 않은 알림 수를 표시한다.
 */

import { Bell } from 'lucide-react';
import Link from 'next/link';

import { useMe } from '@/features/auth/useMe';

import { useNotifications, useNotificationSocket } from './useNotifications';

/** 회원 정보가 확인된 뒤에만 알림 조회와 실시간 구독을 시작하는 버튼을 화면에 붙인다. */
export function NotificationBell() {
  const { data: me } = useMe();
  return me ? <UserBell userId={me.id} /> : null;
}

/** 첫 페이지의 미확인 총수를 표시한다. 99건을 넘으면 배지에는 99+를 쓰고 화면 읽기 도구에는 실제 건수를 제공한다. */
function UserBell({ userId }: { userId: string }) {
  const { data: notifications } = useNotifications(userId);
  useNotificationSocket(userId);
  const count = notifications?.pages[0]?.unreadCount ?? 0;

  return (
    <Link
      href="/notifications"
      aria-label={`알림, 읽지 않음 ${count}개`}
      className="relative inline-flex size-10 shrink-0 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 hover:text-blue-600"
    >
      <Bell size={21} aria-hidden />
      {count > 0 && (
        <span
          aria-hidden
          className="absolute top-0 right-0 grid h-4 min-w-4 place-items-center rounded-full bg-blue-600 px-1 text-[10px] leading-none font-bold text-white ring-2 ring-white"
        >
          {count > 99 ? '99+' : count}
        </span>
      )}
    </Link>
  );
}
