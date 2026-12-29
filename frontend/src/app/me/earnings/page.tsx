/*
 * app/me는 로그인한 회원 본인의 활동과 거래 내역을 확인하는 경로를 모은다.
 * 일한 사람의 입장에서 대금 보관과 수수료, 확정 수익을 확인하는 화면이다.
 */

import { TradeLedger } from '@/features/payments/ledger/TradeLedger';

/** 공용 거래 내역에 수익 보기를 지정해 같은 회원이라도 의뢰인으로 지출한 금액과 분리해 표시한다. */
export default function Page() {
  return <TradeLedger view="FREELANCER" />;
}
