'use client';

/*
 * features/contracts/hooks 폴더는 로그인한 회원 기준으로 계약 조회와 변경 결과를 동기화한다.
 * 이 파일은 목록·상세 조회에 필요한 세션 확인과 변경 후 관련 화면 갱신을 공유한다.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { useMe } from '@/features/auth/useMe';

import { getContract, getContracts, submitAction } from '../contract.api';

/** 회원이 확인된 뒤에 해당 ID의 계약 목록을 조회한다. 화면이 로그인과 목록의 상태를 따로 다루도록 두 결과를 반환한다. */
export function useContracts() {
  const me = useMe();
  const contracts = useQuery({
    queryKey: ['contracts', me.data?.id],
    queryFn: getContracts,
    enabled: !!me.data,
  });
  return { me, contracts };
}

/** 회원 ID와 계약 ID로 상세 캐시를 구분하고 상대방이 변경한 상태를 반영하도록 15초마다 다시 조회한다. */
export function useContract(id: string) {
  const me = useMe();
  const contract = useQuery({
    queryKey: ['contracts', me.data?.id, id],
    // 세션 확인이 끝난 회원만 해당 계약의 최신 조건과 작업 상태를 조회한다.
    queryFn: () => getContract(id),
    enabled: !!me.data,
    refetchInterval: 15_000,
    retry: false,
  });
  return { me, contract };
}

/** 계약 작업 요청에 공통으로 사용할 알림과 갱신 절차를 제공한다. 성공할 때는 화면이 넘긴 문구를, 실패할 때는 오류 내용을 표시한다. */
export function useContractAction(success: string) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: submitAction,
    // 제안과 서명 등 각 호출부에서 전달한 작업별 완료 안내를 표시한다.
    onSuccess: () => toast.success(success),
    // 요청이 거절된 이유를 알리되 화면의 계약 상태는 다음 조회로 확인한다.
    onError: (error) => toast.error(error.message),
    // 작업이 거절된 경우에도 상대가 먼저 조건을 변경했을 수 있다. 계약과 연결된 공고·지원·알림·대화를 함께 갱신한다.
    onSettled: async () => {
      // 키의 첫 항목만 지정하면 목록과 상세처럼 뒷부분이 다른 조회도 한 번에 갱신 대상으로 묶인다.
      // 각 종류의 갱신을 함께 시작하고 Promise.all로 모두 마칠 때까지 기다린다.
      await Promise.all(
        ['contracts', 'projects', 'notifications', 'chat', 'applications'].map((name) =>
          cache.invalidateQueries({ queryKey: [name] }),
        ),
      );
    },
  });
}
