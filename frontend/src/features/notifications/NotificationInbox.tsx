'use client';

/*
 * features/notifications 폴더는 실시간 알림 수신과 알림함 조회, 개별·일괄 읽음 처리를 담당한다.
 * 이 파일은 알림 목록을 이어 붙이고 읽음 처리 후 현재 열 수 있는 업무 화면으로 연결한다.
 */

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, Check, ChevronRight, MailOpen } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { AccessGate } from '@/components/common/AccessGate';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { Button } from '@/components/ui/button';

import { type Notification, readAllNotifications, readNotification } from './notification.api';
import { distinctNotifications, getNotificationPath } from './notification.utils';
import { notificationKey, useNotifications } from './useNotifications';

const notificationTime = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Seoul',
});

/** 로그인한 회원이 확인되면 그 회원의 알림 목록을 연다. */
export function NotificationInbox() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-10">
      <AccessGate>{(me) => <InboxList userId={me.id} />}</AccessGate>
    </div>
  );
}

/** 페이지별 중복을 제거해 목록을 만들고 미확인 수는 첫 페이지에서 읽는다. 일괄 읽음의 기준은 화면의 가장 최신 알림이다. */
function InboxList({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const readAll = useMutation({
    // 목록 맨 위의 알림 ID를 기준으로 삼아 버튼을 누른 직후 새로 도착한 알림까지 읽음으로 바뀌지 않게 한다.
    mutationFn: readAllNotifications,
    // 클릭 전 표시된 미확인 수와 다를 수 있으므로 실제 변경된 수를 서버 응답에서 읽는다.
    onSuccess: ({ count }) => toast.success(count + '개를 읽음 처리했어요.'),
    // 처리하지 못한 경우 읽음으로 간주하지 않고 오류를 안내한다.
    onError: (error) => toast.error(error.message),
    // 처리 중에 온 새 알림도 볼 수 있도록 해당 회원의 목록을 다시 확인한다.
    onSettled: () => queryClient.invalidateQueries({ queryKey: notificationKey(userId) }),
  });
  const { data, error, refetch, hasNextPage, fetchNextPage, isFetching, isFetchingNextPage } =
    useNotifications(userId);
  if (!data && error) return <ErrorMessage message={error.message} onRetry={() => refetch()} />;
  if (!data) return <LoadingSkeleton />;
  const messages = distinctNotifications(data.pages);
  // 첫 페이지가 전체 미확인 건수를 포함하므로 이전 알림을 더 불러와도 페이지별 건수를 더하지 않는다.
  const count = data.pages[0].unreadCount;
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-bold tracking-tight">알림</h1>
        <span className="flex items-center gap-2 text-sm font-medium text-blue-700">
          <MailOpen size={17} aria-hidden />
          읽지 않은 알림 {count}개
          {count > 0 && messages.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              disabled={readAll.isPending}
              onClick={() => readAll.mutate(messages[0].id)}
            >
              모두 읽음
            </Button>
          )}
        </span>
      </div>
      {error && <ErrorMessage message={error.message} onRetry={() => refetch()} />}
      {messages.length === 0 && (
        <EmptyState
          title="아직 알림이 없어요"
          description="지원 결과와 계약 소식을 여기에서 확인할 수 있어요."
        />
      )}
      <ul className="panel divide-y divide-slate-100 overflow-hidden empty:hidden">
        {messages.map((message) => (
          <MessageRow key={message.id} message={message} userId={userId} />
        ))}
      </ul>
      {/* 이전 페이지 요청이 새 알림을 반영하는 첫 페이지 갱신을 취소하지 않게 한다. */}
      {hasNextPage && (
        <Button
          variant="outline"
          disabled={isFetching}
          className="mt-5 w-full"
          onClick={() => fetchNextPage()}
        >
          {isFetchingNextPage ? '불러오는 중…' : '이전 알림 더 보기'}
        </Button>
      )}
    </>
  );
}

/** 알림 한 건의 읽음 상태와 도착 시각을 보여 준다. 읽음 처리 오류는 알림함을 벗어나지 않고 확인할 수 있다. */
function MessageRow({ message, userId }: { message: Notification; userId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { mutate, isPending } = useMutation({
    // 사용자가 선택한 알림 한 건만 읽음으로 처리한다.
    mutationFn: () => readNotification(message.id),
    // 로그인 만료로 한 건을 읽지 못한 경우에도 목록과 헤더가 이전 알림을 계속 표시하지 않도록 다시 조회한다.
    onSettled: () => queryClient.invalidateQueries({ queryKey: notificationKey(userId) }),
    // 읽음 상태를 저장하지 못한 이유를 사용자에게 알린다.
    onError: (error) => toast.error(error.message),
  });
  /** 허용된 앱 내부 경로가 확인된 경우에만 해당 화면으로 이동한다. */
  const openMessage = (notice: Notification) => {
    const destination = getNotificationPath(notice.link);
    if (destination) router.push(destination);
  };
  /** 이미 읽은 후기도 프로필 공개 상태가 달라질 수 있어 클릭할 때 최신 경로를 확인한다. 나머지 읽은 알림은 바로 연다. */
  const handleOpen = () => {
    if (message.readAt && message.type !== 'REVIEW_CREATED') return openMessage(message);
    // 알림 ID는 위에서 이미 정했다. 첫 인수는 비워 두고 이번 요청이 성공했을 때 실행할 이동 함수만 넘긴다.
    mutate(undefined, { onSuccess: openMessage });
  };
  const Icon = message.readAt ? Check : Bell;
  return (
    <li>
      <button
        type="button"
        className="flex w-full items-center gap-3 px-4 py-5 text-left transition-colors hover:bg-slate-50 focus-visible:-outline-offset-2 sm:gap-5 sm:px-6"
        disabled={isPending}
        onClick={handleOpen}
      >
        <span
          className={`grid size-10 shrink-0 place-items-center rounded-full ${message.readAt ? 'bg-slate-100 text-slate-500' : 'bg-blue-50 text-blue-600'}`}
        >
          <Icon size={18} aria-hidden />
          <span className="sr-only">{message.readAt ? '읽음' : '읽지 않음'}</span>
        </span>
        <span className="min-w-0 flex-1 wrap-anywhere">
          <span className="flex items-center gap-2 font-semibold text-slate-900">
            {message.title}
            {!message.readAt && <span className="size-1.5 shrink-0 rounded-full bg-blue-600" />}
          </span>
          <span className="mt-1 block text-sm text-slate-600">{message.message}</span>
          <time dateTime={message.createdAt} className="mt-2 block text-xs text-slate-500">
            {notificationTime.format(new Date(message.createdAt))}
          </time>
        </span>
        <ChevronRight size={17} aria-hidden className="shrink-0 text-slate-400" />
      </button>
    </li>
  );
}
