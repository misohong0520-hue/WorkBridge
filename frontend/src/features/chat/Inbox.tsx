'use client';

/*
 * features/chat 폴더는 계약 전 문의와 계약 대화, 첨부 파일, 메시지함을 담당한다.
 * 이 파일은 같은 회원의 메시지함 조회 결과로 상단의 안 읽은 수와 대화 목록을 함께 표시한다.
 */

import { MessagesSquare } from 'lucide-react';
import Link from 'next/link';

import { AccessGate } from '@/components/common/AccessGate';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/features/contracts/contract.types';
import { ProfileInitial } from '@/features/profile/components/ProfileInitial';

import type { InboxData } from './chat.api';
import { useInbox } from './useChat';

/** 작은 화면에는 대화 아이콘과 숫자를 남긴다. 배지가 99+로 표시되어도 화면 읽기 도구에 실제 개수를 알려 준다. */
export function InboxLink({ userId }: { userId: string }) {
  const { data: inbox } = useInbox(userId);
  const count = inbox?.unreadCount ?? 0;
  return (
    <Link
      href="/messages"
      title="메시지함"
      aria-label={`메시지함, 안 읽은 메시지 ${count}개`}
      className="inline-flex shrink-0 items-center rounded-full text-sm font-semibold text-slate-600 hover:bg-slate-100 hover:text-blue-600"
    >
      <span className="relative inline-flex size-10 items-center justify-center" aria-hidden>
        <MessagesSquare size={21} />
        {count > 0 && (
          <span className="absolute top-0 right-0 grid h-4 min-w-4 place-items-center rounded-full bg-blue-600 px-1 text-[10px] leading-none font-bold text-white ring-2 ring-white">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </span>
      <span className="hidden pr-2 xl:inline">메시지함</span>
    </Link>
  );
}

/** 로그인한 회원의 메시지함을 연다. 목록만 보았을 때는 읽음 처리를 하지 않는다. */
export function Inbox() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <h1 className="mb-6 text-2xl font-bold">메시지함</h1>
      <AccessGate>{(me) => <InboxList userId={me.id} />}</AccessGate>
    </main>
  );
}

/** 서버가 최근 메시지순으로 돌려준 대화들을 표시한다. 첫 문의 전에는 프로젝트를 찾는 경로를 안내한다. */
function InboxList({ userId }: { userId: string }) {
  const { data: inbox, error, refetch } = useInbox(userId);
  if (error) return <ErrorMessage message={error.message} onRetry={() => refetch()} />;
  if (!inbox) return <LoadingSkeleton />;
  if (!inbox.items.length)
    return (
      <EmptyState
        title="아직 대화가 없습니다"
        description="프로젝트 상세나 프리랜서 프로필에서 첫 메시지를 보내 보세요."
        action={
          <Button asChild>
            <Link href="/projects">프로젝트 찾기</Link>
          </Button>
        }
      />
    );
  return (
    <ul className="panel divide-y divide-slate-100">
      {inbox.items.map((room) => (
        <InboxRow key={room.kind + room.id} room={room} />
      ))}
    </ul>
  );
}

/** 계약은 계약 상세의 대화 위치로, 계약 전 문의는 해당 문의방으로 보낸다. 같은 상대라도 공고와 대화 종류를 구분한다. */
function InboxRow({ room }: { room: InboxData['items'][number] }) {
  const { id, kind, counterpart, project, unreadCount } = room;
  const contract = kind === 'CONTRACT';
  const href = contract
    ? '/contracts/' + encodeURIComponent(id) + '#chat'
    : '/messages/' + encodeURIComponent(id);
  const inquiryLabel = project ? '프로젝트 문의' : '프로필 문의';
  return (
    <li>
      <Link
        href={href}
        className="flex items-center gap-3 rounded-2xl p-4 hover:bg-slate-50 sm:gap-4 sm:p-5"
      >
        <ProfileInitial {...counterpart} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="truncate font-semibold">{counterpart.name}</span>
            <span className="rounded-md bg-blue-50 px-2 py-1 text-xs font-medium text-blue-800">
              {contract ? '계약 대화' : inquiryLabel}
            </span>
            <time dateTime={room.updatedAt} className="text-xs text-slate-500 sm:ml-auto">
              {formatDate(room.updatedAt)}
            </time>
          </div>
          {project && (
            <p className="mt-1 truncate text-sm font-medium text-slate-700">{project.title}</p>
          )}
          <p className="mt-1 truncate text-sm text-slate-600">{room.lastMessage}</p>
        </div>
        {unreadCount > 0 && (
          <span className="shrink-0 rounded-full bg-blue-600 px-2 py-1 text-xs font-semibold text-white">
            <span className="sr-only">안 읽은 메시지 </span>
            {unreadCount}
            <span className="sr-only">개</span>
          </span>
        )}
      </Link>
    </li>
  );
}
