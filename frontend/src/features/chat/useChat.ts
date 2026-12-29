/*
 * features/chat 폴더는 계약 전 문의와 계약 대화, 첨부 파일, 메시지함을 담당한다.
 * 이 파일은 회원과 대화별로 조회 결과를 나누고 화면에 보인 마지막 메시지까지만 읽음으로 표시한다.
 */

import { type QueryClient, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { api } from '@/lib/api';
import { readRealtimeQuery, realtimeQueryOptions, refreshRealtimeQuery } from '@/lib/realtime-query';

import { type ChatKind, chatPath, getMessagePage, type InboxData, readThrough } from './chat.api';

/** 헤더와 메시지함이 같은 목록에서 안 읽은 수를 가져온다. 소켓이 끊겨도 주기적으로 최신 상태를 확인한다. */
export function useInbox(userId: string) {
  return useQuery({
    ...realtimeQueryOptions,
    queryKey: ['inbox', userId],
    queryFn: (context) =>
      readRealtimeQuery(context, api<InboxData>('/inbox', { signal: context.signal })),
    refetchInterval: 30000,
  });
}

/** 전송·읽음 결과나 실시간 이벤트가 오면 해당 회원이 보는 대화와 메시지함을 함께 다시 읽는다. */
export function refreshChat(cache: QueryClient, userId: string, kind: ChatKind, id: string) {
  void refreshRealtimeQuery(cache, [kind, userId, id]);
  void refreshRealtimeQuery(cache, ['inbox', userId]);
}

/** 대화 끝의 표시가 열린 탭의 화면 안에 들어왔을 때만 새 읽음 순번을 보고한다. */
function useLastRead(kind: ChatKind, id: string, userId: string, latest: number, read: number) {
  const marker = useRef<HTMLLIElement>(null);
  const cache = useQueryClient();
  useEffect(() => {
    const node = marker.current;
    if (!node || latest <= read) return;
    let active = true;
    let started = false;
    // 중복 요청을 막는다. 실패하면 다음에 대화 끝이 다시 보일 때 같은 순번으로 시도할 수 있다.
    const observer = new IntersectionObserver(([entry]) => {
      if (!active || !entry.isIntersecting || document.hidden || started) return;
      started = true;
      void readThrough(chatPath(kind, id), latest)
        .then(() => {
          if (active) refreshChat(cache, userId, kind, id);
        })
        .catch(() => {
          started = false;
        });
    });
    /** 다른 탭을 보고 있으면 관찰을 멈춘다. 다시 돌아오면 표시가 화면 안에 있는지 재확인한다. */
    const observe = () => {
      observer.disconnect();
      if (!document.hidden) observer.observe(node);
    };
    observe();
    document.addEventListener('visibilitychange', observe);
    return () => {
      active = false;
      observer.disconnect();
      document.removeEventListener('visibilitychange', observe);
    };
  }, [kind, id, userId, read, latest, cache]);
  return marker;
}

/** 최신 페이지부터 불러온 뒤 과거 대화를 앞쪽에 붙인다. 원본 순서를 바꾸지 않아 첫 페이지의 읽음 정보가 기준으로 남는다. */
export function useChat(kind: ChatKind, id: string, userId: string) {
  const path = chatPath(kind, id);
  const query = useInfiniteQuery({
    ...realtimeQueryOptions,
    queryKey: [kind, userId, id],
    // 이전 대화는 서버가 알려 준 순번보다 앞선 구간부터 읽는다. 화면을 떠나면 진행 중인 조회를 취소한다.
    queryFn: (context) =>
      readRealtimeQuery(context, getMessagePage(path, context.pageParam, context.signal)),
    initialPageParam: null as number | null,
    getNextPageParam: (page) => page.nextBefore,
    refetchInterval: 30000,
  });
  const latest = query.data?.pages[0];
  const items =
    query.data?.pages
      .slice()
      .reverse()
      .flatMap((page) => page.items) ?? [];
  const last = items.at(-1)?.sequence ?? 0;
  const marker = useLastRead(kind, id, userId, last, latest?.readThrough ?? 0);
  return { path, query, latest, items, last, marker };
}
