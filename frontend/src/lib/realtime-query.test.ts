/*
 * lib 폴더는 여러 화면에서 함께 쓰는 조회 방법을 관리한다.
 * 이 파일은 실제 조회 캐시에 응답을 늦게 보내거나 접근을 거절해 대화와 알림의 갱신을 검증한다.
 */

import { InfiniteQueryObserver, QueryClient, QueryObserver } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';

import { ApiError } from './api';
import { readRealtimeQuery, realtimeQueryOptions, refreshRealtimeQuery } from './realtime-query';

describe('대화와 알림의 실시간 조회', () => {
  it('첫 응답 전에 재접속하면 해당 회원의 대화만 다시 읽고 늦은 응답은 무시한다', async () => {
    const client = new QueryClient();
    const pending = Promise.withResolvers<string>();
    const queryKey = ['inquiry', 'me', 'room'];
    const otherKey = ['inquiry', 'other', 'room'];
    client.setQueryData(otherKey, '다른 회원');
    // 첫 요청은 재접속 이전의 내용을 담고 있다. 취소된 요청에도 응답이 늦게 도착할 수 있다.
    const load = vi
      .fn<() => Promise<string>>()
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValue('새 메시지');
    const observer = new QueryObserver(client, { queryKey, queryFn: load });
    const unsubscribe = observer.subscribe(vi.fn());
    try {
      const refresh = refreshRealtimeQuery(client, ['inquiry', 'me']);
      pending.resolve('이전 메시지');
      await refresh;
      expect(observer.getCurrentResult().data).toBe('새 메시지');
      expect(client.getQueryState(otherKey)?.isInvalidated).toBe(false);
    } finally {
      unsubscribe();
      client.clear();
    }
  });

  it('취소한 요청이 뒤늦게 거절돼도 새로 받은 메시지함을 지우지 않는다', async () => {
    const client = new QueryClient();
    const queryKey = ['inbox', 'me'];
    client.setQueryData(queryKey, '이전 목록');
    const pending = Promise.withResolvers<string>();
    const load = vi
      .fn<() => Promise<string>>()
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValue('새 목록');
    const observer = new QueryObserver(client, {
      ...realtimeQueryOptions,
      queryKey,
      queryFn: (context) => readRealtimeQuery(context, load()),
    });
    // 새 요청이 앞선 요청을 취소한 뒤에도 늦은 응답이 도착하는 상황을 재현한다.
    const previous = observer.refetch();
    await observer.refetch();
    pending.reject(new ApiError('이전 요청 거절', 401, 'DENIED'));
    await previous;
    expect(client.getQueryData(queryKey)).toBe('새 목록');
    client.clear();
  });

  // 대화가 없을 때도 본문은 숨기되 로그인 상태는 세션·권한 문제일 때만 다시 확인한다.
  it.each([401, 403, 404])(
    '접근이 거절되면 이전 대화 노출과 자동 재시도를 막는다 (%i)',
    async (status) => {
      const client = new QueryClient();
      const queryKey = ['chat', 'me', 'room'];
      client.setQueryData(['me'], { id: 'me' });
      client.setQueryData(queryKey, { pages: ['이전 대화'], pageParams: [null] });
      const denied = new ApiError('조회 거절', status, 'DENIED');
      const load = vi.fn<() => Promise<string>>().mockRejectedValue(denied);
      // 첫 페이지를 읽은 뒤 과거 내역을 더 불러올 때 거절되면 앞서 읽은 페이지도 남기지 않는다.
      const observer = new InfiniteQueryObserver(client, {
        ...realtimeQueryOptions,
        queryKey,
        queryFn: (context) => readRealtimeQuery(context, load()),
        initialPageParam: null as number | null,
        getNextPageParam: () => 10,
      });
      const result = await observer.fetchNextPage();
      expect(load).toHaveBeenCalledTimes(1);
      expect(result.error).toBe(denied);
      expect(result.data).toBeUndefined();
      expect(client.getQueryData(queryKey)).toBeUndefined();
      expect(client.getQueryState(['me'])?.isInvalidated).toBe(status !== 404);
      client.clear();
    },
  );

  it('통신 장애에는 기존 알림을 유지하되 접근이 거절된 후에는 다시 노출하지 않는다', async () => {
    const client = new QueryClient();
    const queryKey = ['notifications', 'me'];
    client.setQueryData(queryKey, '이전 알림');
    // 접근 거절 전과 후에 통신 장애가 한 번씩 생긴다. 자동 재시도도 실패한 뒤 수동으로 다시 조회한다.
    const load = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('연결 끊김'))
      .mockRejectedValueOnce(new Error('연결 끊김'))
      .mockRejectedValueOnce(new ApiError('조회 거절', 403, 'DENIED'))
      .mockRejectedValueOnce(new Error('연결 끊김'))
      .mockRejectedValueOnce(new Error('연결 끊김'))
      .mockResolvedValue('새 알림');
    const observer = new QueryObserver(client, {
      ...realtimeQueryOptions,
      queryKey,
      queryFn: (context) => readRealtimeQuery(context, load()),
      retryDelay: 0,
    });
    expect((await observer.refetch()).data).toBe('이전 알림');
    expect((await observer.refetch()).data).toBeUndefined();
    expect((await observer.refetch()).data).toBeUndefined();
    expect(load).toHaveBeenCalledTimes(5);
    expect((await observer.refetch()).data).toBe('새 알림');
    client.clear();
  });
});
