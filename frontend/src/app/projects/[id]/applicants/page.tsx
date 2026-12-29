/*
 * app/projects는 프로젝트의 탐색, 등록, 상세, 편집과 지원자 검토 경로를 관리한다.
 * 공고 작성자가 지원서를 확인하고 선정 또는 거절할 수 있는 화면이다.
 */

import { Applicants } from '@/features/applications/Applicants';

export const metadata = { title: '지원자 관리' };

/** URL의 ID는 공고 번호다. 이를 Applicants에 넘겨 해당 공고의 지원자만 조회하게 한다. */
export default async function ApplicantsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Applicants projectId={id} />;
}
