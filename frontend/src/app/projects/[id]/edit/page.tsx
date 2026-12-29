/*
 * app/projects는 프로젝트의 탐색, 등록, 상세, 편집과 지원자 검토 경로를 관리한다.
 * 이미 저장된 공고의 편집 주소를 공통 작성 화면에 연결한다.
 */

import { ProjectEditor } from '@/features/projects/manage/ProjectEditor';

export const metadata = { title: '프로젝트 수정' };

/** 공고 번호를 전달해 ProjectEditor가 저장된 값을 불러와 수정 모드로 열리게 한다. */
export default async function EditProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProjectEditor projectId={id} />;
}
