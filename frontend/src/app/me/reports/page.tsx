/*
 * app/me는 로그인한 회원 본인의 활동과 거래 내역을 확인하는 경로를 모은다.
 * 본인이 제출한 신고의 처리 현황을 확인하는 경로다.
 */

import { ModerationList } from '@/features/moderation/ModerationList';

/** 공통 목록에 내 신고 전용 주소를 전달해 관리자용 전체 목록과 구분한다. */
export default function Page() {
  return <ModerationList path="/me/reports" />;
}
