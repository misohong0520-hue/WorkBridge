'use client';

/*
 * features/projects/components 폴더는 공고를 검색하고 조건에 맞는 프로젝트를 비교하거나 저장하는 화면을 모은다.
 * 이 파일은 현재 공고의 상세 화면에 함께 살펴볼 만한 다른 공고를 연결한다.
 */

import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api';

import type { Project } from '../project.types';
import { ProjectList } from './ProjectList';

/** 공고와 조회 회원별로 추천 결과를 구분해 저장하고, 표시할 항목이 있을 때만 목록과 제목을 렌더링한다. */
export function RelatedProjects({ projectId, userId }: { projectId: string; userId?: string }) {
  const { data } = useQuery({
    queryKey: ['projects', 'related', projectId, userId],
    // 현재 공고 ID에 대한 관련 목록만 가져와 다른 공고로 이동할 때 남은 요청을 중단할 수 있게 한다.
    queryFn: ({ signal }) => api<Project[]>('/projects/' + projectId + '/related', { signal }),
  });
  if (!data?.length) return null;
  return (
    <section className="mt-10" aria-labelledby="matching-projects">
      <h2 id="matching-projects" className="mb-4 text-xl font-bold tracking-tight">
        비슷한 프로젝트
      </h2>
      <ProjectList items={data} />
    </section>
  );
}
