/*
 * app/me는 로그인한 회원 본인의 활동과 거래 내역을 확인하는 경로를 모은다.
 * 직접 작성한 공고를 찾고 수정과 지원자 관리로 이동하는 경로다.
 */

import { MyProjects } from '@/features/projects/manage/MyProjects';

export const metadata = { title: '내 프로젝트' };

/** MyProjects를 표시해 본인이 등록한 공고를 전체 공개 목록과 구분해 조회한다. */
export default function MyProjectsPage() {
  return <MyProjects />;
}
