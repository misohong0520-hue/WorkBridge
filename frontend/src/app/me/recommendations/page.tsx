/*
 * app/me는 로그인한 회원 본인의 활동과 거래 내역을 확인하는 경로를 모은다.
 * 회원의 활동 정보와 공고 조건을 바탕으로 추천받은 프로젝트를 보여주는 경로다.
 */

import { SavedProjects } from '@/features/projects/components/SavedProjects';
export const metadata = { title: '맞춤 추천' };

/** 저장 목록 화면을 추천 모드로 열어 직접 북마크한 목록과 다른 조회 조건을 사용한다. */
export default function Page() {
  return <SavedProjects collection="recommendations" />;
}
