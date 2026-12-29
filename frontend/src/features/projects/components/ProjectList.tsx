/*
 * features/projects/components 폴더는 공고를 검색하고 조건에 맞는 프로젝트를 비교하거나 저장하는 화면을 모은다.
 * 이 파일은 탐색, 관심 목록과 추천 화면이 같은 카드 배치를 사용하도록 한다.
 */

import type { Project } from '../project.types';
import { ProjectCard } from './ProjectCard';

/** 받은 공고의 순서를 유지하며 화면 너비에 맞춰 한 줄에 한 장부터 세 장까지 배치한다. */
export function ProjectList({ items }: { items: Project[] }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((project) => (
        <ProjectCard project={project} key={project.id} />
      ))}
    </div>
  );
}
