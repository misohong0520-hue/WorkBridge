/*
 * app/me는 로그인한 회원 본인의 활동과 거래 내역을 확인하는 경로를 모은다.
 * 내 지원 현황에서 제출한 지원서와 선정 결과를 확인하는 경로다.
 */

import { MyApplications } from '@/features/applications/MyApplications';

export const metadata = { title: '내 지원 내역' };

/** MyApplications를 열어 현재 회원이 제출한 지원서의 조회와 상태별 이동을 처리하게 한다. */
export default function MyApplicationsPage() {
  return <MyApplications />;
}
