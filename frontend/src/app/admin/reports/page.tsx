/*
 * app/admin은 관리 권한이 필요한 지표, 회원, 신고와 정산 화면의 경로를 모은다.
 * 접수된 신고를 검토하고 처리 이력을 확인하는 화면의 시작점이다.
 */

import { ModerationList } from '@/features/moderation/ModerationList';

/** 공통 관리 목록에 관리자용 신고 경로를 지정해 본인 신고 내역과 구분한다. */
export default function Page() {
  return <ModerationList path="/admin/reports" />;
}
