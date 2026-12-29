/*
 * frontend/src/lib는 여러 화면이 함께 쓰는 통신과 조회 설정을 관리한다.
 * 이 파일은 알림·메시지함·대화에서 실시간 변경과 접근 거절을 같은 방식으로 처리한다.
 */

import type { QueryClient, QueryFunctionContext, QueryKey } from '@tanstack/react-query';

import { ApiError } from './api';

/** 실시간 변경이 생긴 회원의 목록 또는 대화를 다시 읽는다. 재접속 때는 여러 대화를 한꺼번에 갱신한다. */
export async function refreshRealtimeQuery(client: QueryClient, queryKey: QueryKey) {
  // 저장된 결과가 아직 없으면 일반 갱신은 진행 중인 첫 요청을 재사용한다.
  // 변경 전의 응답이 새 내용을 가리지 않도록 해당 요청만 먼저 취소한다.
  await client.cancelQueries({
    queryKey,
    fetchStatus: 'fetching',
    predicate: (query) => query.state.data === undefined,
  });
  await client.invalidateQueries({ queryKey });
}

/** 대화 참여자가 아니면 서버는 방의 존재를 알리지 않도록 404로 응답한다. 이때도 이전 내역을 지운다. */
function accessDenied(error: unknown): error is ApiError {
  return error instanceof ApiError && [401, 403, 404].includes(error.status);
}

// 마지막 구독이 끝나면 개인 정보를 비우고, 다른 탭에서 돌아오면 다시 조회한다.
export const realtimeQueryOptions = {
  gcTime: 0,
  refetchOnWindowFocus: 'always',
  // 권한이 거절된 요청은 반복하지 않는다. 일시적인 통신 장애는 한 번 더 시도한다.
  retry: (failures: number, error: Error) => !accessDenied(error) && failures < 1,
} as const;

/** 조회가 거절되면 해당 대화나 목록의 이전 내용을 지우고, 세션에 문제가 있을 때만 로그인 상태도 다시 확인한다. */
export async function readRealtimeQuery<T>(
  { client, queryKey, signal }: Pick<QueryFunctionContext, 'client' | 'queryKey' | 'signal'>,
  response: Promise<T>,
) {
  try {
    return await response;
  } catch (error) {
    // 취소된 응답이 새 자료를 지우거나 일시적인 장애가 대화 입력창을 닫게 하지 않는다.
    if (signal.aborted || !accessDenied(error)) throw error;
    // 재조회 실패 시 기본 동작은 이전 결과를 남긴다. 오류를 전달하기 전에 같은 키의 개인 내역만 비운다.
    const query = client.getQueryCache().find({ queryKey, exact: true });
    query?.setState({ data: undefined, dataUpdatedAt: 0, status: 'error', error });
    if (error.status !== 404) void client.invalidateQueries({ queryKey: ['me'] });
    throw error;
  }
}
