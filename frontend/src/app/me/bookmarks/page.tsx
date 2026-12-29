/*
 * app/me는 로그인한 회원 본인의 활동과 거래 내역을 확인하는 경로를 모은다.
 * 사용자가 저장한 공고만 한곳에 모아 보는 주소다.
 */

import { SavedProjects } from '@/features/projects/components/SavedProjects';
export const metadata = { title: '관심 프로젝트' };

/** 저장 목록 컴포넌트에 북마크 분류를 지정해 개인 추천과 다른 자료를 조회하게 한다. */
export default function Page() {
  return <SavedProjects collection="bookmarks" />;
}
