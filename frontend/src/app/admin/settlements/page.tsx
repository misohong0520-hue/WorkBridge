/*
 * app/admin은 관리 권한이 필요한 지표, 회원, 신고와 정산 화면의 경로를 모은다.
 * 보관액과 환불 또는 정산 결과를 주문 단위로 대조하는 화면의 시작점이다.
 */

import { TradeLedger } from '@/features/payments/ledger/TradeLedger';

/** 거래 내역 컴포넌트를 관리자 보기로 열어 담당 권한에 맞는 처리 도구를 사용하게 한다. */
export default function Page() {
  return <TradeLedger view="ADMIN" />;
}
