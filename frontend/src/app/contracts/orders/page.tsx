/*
 * app/contracts/orders는 한 회원이 진행하는 개인 거래의 상세 화면과 결제 복귀 경로를 맡는다.
 * 개인 거래의 목록 주소를 기존 내 계약 화면과 연결한다.
 */

import { redirect } from 'next/navigation';

/** 개별 거래 번호가 없는 목록 요청은 일반 계약과 개인 거래를 함께 볼 수 있는 경로로 보낸다. */
export default function Page() {
  redirect('/contracts');
}
