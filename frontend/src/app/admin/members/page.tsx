/*
 * app/admin은 관리 권한이 필요한 지표, 회원, 신고와 정산 화면의 경로를 모은다.
 * 회원 관리 주소에서 운영 담당자가 이용 상태를 확인할 수 있는 목록을 연다.
 */

import { ModerationList } from '@/features/moderation/ModerationList';

/** 공통 관리 목록에 회원 경로를 전달해 신고 처리 대신 회원 조회와 이용 제한 동작을 표시한다. */
export default function Page() {
  return <ModerationList path="/admin/members" />;
}
