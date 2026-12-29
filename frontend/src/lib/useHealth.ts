'use client';

/*
 * frontend/src/lib는 여러 화면에서 함께 쓰는 통신과 인증, 스타일 관련 도구를 설정한다.
 * 서버 설정에 맞게 화면에서 견적과 업로드, 결제 기능을 사용할 수 있는지 확인한다.
 */

import { useQuery } from '@tanstack/react-query';

import { isTossTestKey } from '@/features/payments/toss';

import { apiClient } from './api';

/** 서비스 상태 조회 결과와 함께 검증한 토스 테스트 공개 키와 결제 가능 여부를 반환한다. */
export function useHealth() {
  const query = useQuery({
    queryKey: ['health'],
    /** 상태 API가 정상 데이터를 주지 않으면 오류로 처리해 설정을 읽지 못한 경우와 기능이 꺼진 경우를 구별한다. */
    queryFn: async () => {
      const { data } = await apiClient.GET('/api/v1/health');
      if (!data) throw new Error('서비스 상태를 확인할 수 없습니다.');
      return data;
    },
    // 여러 화면이 같은 health 결과를 30초 동안 최신 상태로 취급한다. 그동안 화면을 오가도 매번 서버 설정을 다시 읽을 필요가 없다.
    staleTime: 30_000,
  });
  const health = query.data;
  // 서버가 토스를 활성화했어도 공개 키가 테스트 형식일 때만 결제창으로 넘긴다. 모의 결제는 공개 키가 없어도 진행할 수 있다.
  const clientKey =
    health?.tossEnabled && isTossTestKey(health.tossClientKey) ? health.tossClientKey : undefined;
  const paymentEnabled = Boolean(clientKey || health?.mockPaymentsEnabled);
  return { ...query, clientKey, paymentEnabled };
}
