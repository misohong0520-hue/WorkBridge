/*
 * app/projects는 프로젝트의 탐색, 등록, 상세, 편집과 지원자 검토 경로를 관리한다.
 * 공고 하나의 내용과 지원 동작을 확인할 수 있는 상세 화면이다.
 */

import { ProjectDetail } from '@/features/projects/manage/ProjectDetail';

/**
 * 예를 들어 /projects/abc?paired=1에서 abc는 공고 번호이고 paired는 화면이 사용할 지원 방식을 고르는 요청이다.
 * ProjectDetail에서 로그인한 계정도 확인한 뒤 개인 거래 버튼을 표시할지 결정한다.
 */
export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ paired?: string }>;
}) {
  const { id } = await params;
  return <ProjectDetail projectId={id} paired={(await searchParams).paired === '1'} />;
}
