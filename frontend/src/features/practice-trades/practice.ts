/*
 * features/practice-trades 폴더는 예시 상대와 진행하는 거래를 회원별 개인 기록으로 관리한다.
 * 이 파일은 개인 거래 화면과 API의 경로, 캐시 키, 단계별 요청 형식과 표시 문구를 공유한다.
 */

import type { components } from '@/generated/api';
import { api } from '@/lib/api';

export type Practice = components['schemas']['Practice'];

export type PracticeAction =
  | { action: 'SIGN'; name: string; consent: true }
  | { action: 'PAY' }
  | { action: 'DELIVER'; message: string }
  | { action: 'APPROVE' }
  | { action: 'REVIEW'; rating: number; comment: string };

/** 개인 거래 ID를 브라우저에서 열 수 있는 계약 상세 주소로 바꾼다. */
export const practicePath = (id: string) => '/contracts/orders/' + encodeURIComponent(id);

/** 상대방의 자동 서명만으로는 PDF를 발급하지 않는다. 거래 단계와 회원이 직접 입력한 서명 이름을 함께 확인한다. */
export function hasPracticeSignature(trade: Practice) {
  return trade.status !== 'SIGNING' && Boolean(trade.signer?.trim());
}

/** 개인 거래 한 건을 조회하거나 후속 작업을 요청할 API 기본 경로를 만든다. */
export const practiceApi = (id: string) => '/practice/' + encodeURIComponent(id);

/** 로그인 계정이 달라져도 개인 거래 기록이 섞이지 않도록 회원 ID별 캐시 키를 만든다. */
export const practiceKey = (userId: string) => ['practice', userId] as const;

/** 여러 화면에서 내 거래를 같은 키로 조회하도록 설정을 반환한다. 다시 조회할 때 오래된 결과를 최신으로 간주하지 않는다. */
export function practiceList(userId: string) {
  return {
    queryKey: practiceKey(userId),
    // 로그인한 회원의 개인 거래만 불러온다. 화면을 떠날 때 진행 중인 조회를 취소할 수 있다.
    queryFn: ({ signal }: { signal: AbortSignal }) => api<Practice[]>('/practice', { signal }),
    staleTime: 0,
  };
}

/** 개인 거래 작업에 필요한 입력을 JSON으로 전송한다. 주문 생성처럼 응답이 다르면 호출하는 쪽에서 반환 타입을 지정한다. */
export function practicePost<T = Practice>(path: string, input: object) {
  return api<T>(path, { method: 'POST', body: JSON.stringify(input) });
}

/** 결제 결과 확인이 진행 중이면 이를 우선 안내한다. 그 외에는 거래 단계별로 지금 할 일이나 완료 상태를 표시한다. */
export function practiceStatus(trade: Practice) {
  if (trade.paymentPending) return '결제 확인 중';
  return {
    SIGNING: '계약 서명',
    SIGNED: '결제 대기',
    ACTIVE: '납품하기',
    DELIVERED: '검수 대기',
    COMPLETED: '후기 작성',
    REVIEWED: '거래 완료',
  }[trade.status];
}
