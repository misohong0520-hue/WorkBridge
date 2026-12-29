'use client';

/*
 * features/auth 폴더는 로그인과 가입, 첫 활동 선택, 현재 회원 조회를 담당한다.
 * 이 파일은 여러 화면이 공유하는 내 정보 조회 결과와 첫 렌더링의 대기 상태를 관리한다.
 */

import { useQuery } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

import type { components } from '@/generated/api';
import { api, ApiError } from '@/lib/api';
export type Me = components['schemas']['Me'];

/** 서버와 브라우저의 첫 렌더링만 구분하면 되므로 외부 이벤트를 구독하지 않고 빈 정리 함수를 돌려준다. */
const subscribe = () => () => {};

/** 브라우저가 첫 화면에 React를 연결한 뒤에는 조회 결과를 표시할 수 있다고 알린다. */
const clientSnapshot = () => true;

/** 서버와 브라우저가 처음 그리는 화면에서는 세션 조회 결과를 잠시 숨긴다. */
const serverSnapshot = () => false;

/** 내 정보를 조회하고 창에 다시 초점이 오면 세션을 재확인한다. 로그인 전과 통신 실패를 구별해 반환한다. */
export function useMe() {
  // React가 서버에서 받은 HTML에 동작을 연결하는 동안에는 로그인 정보를 아직 읽는 중으로 표시한다.
  // 헤더에서 회원 조회를 이미 끝냈더라도 첫 화면이 서버가 보낸 내용과 달라지는 일을 막는다.
  const hydrated = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  const query = useQuery({
    queryKey: ['me'],
    // 401은 로그인 전 상태이므로 null로 표현한다. 다른 오류는 화면이 실패를 안내하도록 그대로 전달한다.
    queryFn: async () => {
      try {
        return await api<Me>('/me');
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    // 일반 조회 결과는 30초간 최신으로 취급한다. 다른 탭에서 로그아웃했을 수 있어 이 창으로 돌아오면 다시 확인한다.
    staleTime: 30000,
    retry: false,
    refetchOnWindowFocus: 'always',
  });
  if (!hydrated) return { ...query, isPending: true as const, data: undefined, error: null };
  return query;
}
