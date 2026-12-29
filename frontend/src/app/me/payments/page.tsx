/*
 * app/me는 로그인한 회원 본인의 활동과 거래 내역을 확인하는 경로를 모은다.
 * 일을 맡긴 사람의 승인액, 환불액과 순지출을 확인하는 화면이다.
 */

import { TradeLedger } from '@/features/payments/ledger/TradeLedger';

/** 공용 거래 내역에 의뢰인 보기를 지정해 본인이 지불한 주문을 기준으로 금액을 보여준다. */
export default function Page() {
  return <TradeLedger view="CLIENT" />;
}
