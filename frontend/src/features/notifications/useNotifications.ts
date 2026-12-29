/*
 * features/notifications 폴더는 실시간 알림 수신과 알림함 조회, 개별·일괄 읽음 처리를 담당한다.
 * 이 파일은 헤더의 실시간 연결 하나로 알림과 메시지함, 계약 대화와 문의를 각각 갱신한다.
 */

import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { toast } from 'sonner';

import { refreshChat } from '@/features/chat/useChat';
import { API_ORIGIN, ApiError } from '@/lib/api';

import { getNotifications } from './notification.api';

/** 계정별로 분리하면서 헤더와 알림함은 같은 결과를 쓸 수 있도록 회원 ID로 캐시 키를 만든다. */
export const notificationKey = (userId: string) => ['notifications', userId] as const;

/** 세션이 끝나거나 이용이 제한된 경우에는 이전 응답에 있던 개인 알림을 다시 표시하지 않는다. */
function accessDenied(error: unknown) {
  return error instanceof ApiError && [401, 403].includes(error.status);
}

/** 서버가 돌려준 다음 커서로 이전 알림을 이어 읽고 창에 다시 초점이 오면 최신 상태를 확인한다. */
export function useNotifications(userId: string) {
  const cache = useQueryClient();
  const list = useInfiniteQuery({
    queryKey: notificationKey(userId),
    // 첫 요청은 위치를 비워 최신 알림을 받고 다음 요청은 직전 응답의 커서에서 이어 간다.
    queryFn: async ({ pageParam, signal }) => {
      try {
        return await getNotifications(pageParam, signal);
      } catch (error) {
        // 소켓 종료 안내를 받지 못한 경우에도 서버가 조회를 거절하면 헤더와 알림함의 로그인 상태를 확인한다.
        if (accessDenied(error)) void cache.invalidateQueries({ queryKey: ['me'] });
        throw error;
      }
    },
    // 로그인한 동안에는 헤더가 목록을 구독한다. 로그아웃이나 계정 변경으로 구독이 끝나면 즉시 비운다.
    gcTime: 0,
    retry: (failures, error) => !accessDenied(error) && failures < 1,
    initialPageParam: null as string | null,
    // 다음 위치가 없으면 더 불러올 알림도 없는 것으로 판단한다.
    getNextPageParam: (page) => page.nextCursor,
    refetchOnWindowFocus: 'always',
  });
  return accessDenied(list.error) ? { ...list, data: undefined } : list;
}

/**
 * 헤더에서만 구독해 알림함을 열어도 한 탭에서 연결을 하나만 유지한다.
 * 로그인 세션으로 알림과 대화 이벤트를 받다가 사용자가 바뀌거나 헤더가 사라지면 구독과 연결을 정리한다.
 */
export function useNotificationSocket(userId: string) {
  const queryClient = useQueryClient();
  useEffect(() => {
    // 서버가 연결을 시작한 회원을 확인할 수 있게 로그인 쿠키를 함께 보낸다. 실제 연결은 아래 socket.connect()에서 시작한다.
    const socket = io(API_ORIGIN || window.location.origin, {
      withCredentials: true,
      autoConnect: false,
    });
    /** 실시간 변경 전의 응답이 뒤늦게 도착해도 새 알림이나 읽음 상태를 놓치지 않도록 다시 조회한다. */
    const refreshNotifications = async () => {
      const queryKey = notificationKey(userId);
      // 첫 응답이 없으면 일반 갱신 요청은 이미 진행 중인 조회를 재사용한다. 이 경우에는 이전 요청을 먼저 취소한다.
      if (queryClient.getQueryData(queryKey) === undefined) {
        await queryClient.cancelQueries({ queryKey });
      }
      await queryClient.invalidateQueries({ queryKey });
    };
    const chatKeys = ['chat', 'inquiry', 'inbox'];
    /** 연결 직후와 새 알림 수신 시 의뢰, 공고, 지원, 계약과 대화를 다시 확인해 연결이 끊긴 동안의 변경도 반영한다. */
    const refreshActivity = () => {
      void refreshNotifications();
      // 알림에는 거래 내용이 없으므로 현재 로그인한 회원의 의뢰 목록을 다시 가져온다.
      for (const key of ['invitations', ...chatKeys]) {
        void queryClient.invalidateQueries({ queryKey: [key, userId] });
      }
      for (const key of ['projects', 'applications', 'contracts']) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    };
    /** 관련 화면을 갱신하고 알림 ID를 안내 메시지의 키로 써 동일 사건의 안내가 겹치지 않게 한다. */
    const handleCreated = (event: { id: string }) => {
      refreshActivity();
      toast('새 알림이 도착했습니다.', { id: event.id });
    };

    /** 계약 대화에서 메시지나 읽음 위치가 바뀌면 해당 대화와 현재 회원의 메시지함을 다시 읽는다. */
    const refreshContract = ({ contractId }: { contractId: string }) =>
      refreshChat(queryClient, userId, 'chat', contractId);
    /** 계약 전 문의는 계약 번호가 없으므로 별도의 문의 번호로 찾아 갱신한다. */
    const refreshInquiry = ({ inquiryId }: { inquiryId: string }) =>
      refreshChat(queryClient, userId, 'inquiry', inquiryId);
    socket.on('chat:changed', refreshContract);
    socket.on('chat:read', refreshContract);
    socket.on('inquiry:changed', refreshInquiry);
    socket.on('inquiry:read', refreshInquiry);
    socket.on('connect', refreshActivity);
    // 서버가 연결을 끊은 경우에는 개인 알림과 대화 캐시를 비우고 로그인 상태도 다시 확인한다.
    socket.on('disconnect', (reason) => {
      if (reason !== 'io server disconnect') return;
      queryClient.removeQueries({ queryKey: notificationKey(userId) });
      for (const key of chatKeys) queryClient.removeQueries({ queryKey: [key, userId] });
      void queryClient.invalidateQueries({ queryKey: ['me'] });
    });
    socket.on('notification:created', handleCreated);
    socket.on('notification:read', refreshNotifications);
    // 연결 직후 발생하는 이벤트도 받도록 모든 수신 함수를 등록한 다음 소켓을 연결한다.
    socket.connect();
    // 헤더가 사라지거나 계정이 바뀌기 전에 이 함수가 실행된다. 등록한 함수를 그대로 넘겨야 해당 구독을 해제할 수 있다.
    return () => {
      socket.off('chat:changed', refreshContract);
      socket.off('chat:read', refreshContract);
      socket.off('inquiry:changed', refreshInquiry);
      socket.off('inquiry:read', refreshInquiry);
      socket.off('connect', refreshActivity);
      socket.off('notification:created', handleCreated);
      socket.off('notification:read', refreshNotifications);
      socket.disconnect();
    };
  }, [queryClient, userId]);
}
