'use client';

/*
 * features/projects/manage 폴더는 공고의 작성과 수정부터 게시, 지원 현황 확인과 모집 마감까지 담당한다.
 * 이 파일은 새 공고와 기존 공고가 같은 입력 폼을 쓰도록 하고 편집 가능 여부를 먼저 확인한다.
 */

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';

import { AccessGate } from '@/components/common/AccessGate';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';

import { ProjectForm } from './ProjectForm';
import { useProject } from './useProject';

/** 공고 ID가 있으면 해당 공고의 편집 화면을 열고, 없으면 로그인한 회원을 위한 등록 폼을 준비한다. */
export function ProjectEditor({ projectId }: { projectId?: string }) {
  return (
    <div className="mx-auto max-w-3xl px-5 py-10">
      <Link
        href={projectId ? `/projects/${projectId}` : '/me/projects'}
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-blue-700"
      >
        <ArrowLeft size={16} aria-hidden />
        {projectId ? '프로젝트 상세' : '내 프로젝트'}
      </Link>
      <h1 className="mt-6 text-3xl font-bold tracking-tight text-slate-950">
        프로젝트 {projectId ? '수정' : '등록'}
      </h1>
      <p className="mt-2 mb-8 text-sm leading-6 break-keep text-slate-600">
        필요한 작업과 원하는 결과물을 자세히 적을수록 적합한 프리랜서를 찾기 쉬워요.
      </p>
      <AccessGate role="CLIENT">
        {(me) =>
          projectId ? <EditExisting projectId={projectId} userId={me.id} /> : <ProjectForm key={me.id} />
        }
      </AccessGate>
    </div>
  );
}

/** 작성자 본인의 초안, 모집 중 또는 예약 공고만 편집 폼에 넘긴다. 조회 실패와 수정 불가 사유를 따로 안내한다. */
function EditExisting({ projectId, userId }: { projectId: string; userId: string }) {
  const { data: project, error, refetch } = useProject(projectId, userId);
  if (error) return <ErrorMessage message={error.message} onRetry={() => refetch()} />;
  if (!project) return <LoadingSkeleton />;
  if (project.ownerId !== userId || !['DRAFT', 'OPEN', 'SCHEDULED'].includes(project.status)) {
    return (
      <EmptyState
        title="이 프로젝트는 수정할 수 없어요"
        description="직접 작성한 초안이나 모집 예정 또는 모집 중인 공고만 수정할 수 있습니다."
      />
    );
  }
  return <ProjectForm key={projectId} project={project} />;
}
