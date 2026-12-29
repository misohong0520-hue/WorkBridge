/*
 * app/projects는 프로젝트의 탐색, 등록, 상세, 편집과 지원자 검토 경로를 관리한다.
 * 새 프로젝트의 기본 정보와 일정, 예산, 기술을 입력하는 시작 화면이다.
 */

import { ProjectEditor } from '@/features/projects/manage/ProjectEditor';

export const metadata = { title: '프로젝트 등록' };

/** 공고 ID 없이 ProjectEditor를 열어 기존 공고를 수정하지 않고 새 초안부터 작성하게 한다. */
export default function NewProjectPage() {
  return <ProjectEditor />;
}
