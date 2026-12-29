'use client';

/*
 * features/applications 폴더는 지원서 제출과 공고별 심사, 지원 결과 확인을 담당한다.
 * 이 파일은 공고 상세에서 들어온 사용자가 작성자인지 확인한 뒤 지원자 조회를 시작한다.
 */

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';

import { AccessGate } from '@/components/common/AccessGate';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { ProjectStatusBadge } from '@/features/projects/components/ProjectStatusBadge';
import { isRecruiting } from '@/features/projects/manage/project.format';
import { useProject } from '@/features/projects/manage/useProject';

import { ApplicantList } from './ApplicantList';
import { useApplicants } from './useApplications';

/** 로그인한 회원의 ID와 공고 ID를 전달한다. 실제로 지원서를 볼 수 있는지는 아래에서 공고 작성자와 비교한다. */
export function Applicants({ projectId }: { projectId: string }) {
  return (
    <div className="mx-auto max-w-4xl px-5 py-10">
      <Link
        href={`/projects/${projectId}`}
        className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-blue-700"
      >
        <ArrowLeft size={16} aria-hidden /> 프로젝트 상세
      </Link>
      <AccessGate role="CLIENT">
        {(me) => <ApplicantsView projectId={projectId} userId={me.id} />}
      </AccessGate>
    </div>
  );
}

/** 공고를 먼저 읽어 작성자 여부를 확인한다. 모집이 끝난 공고도 목록은 열고 결정 기능만 끈다. */
function ApplicantsView({ projectId, userId }: { projectId: string; userId: string }) {
  const { data: project, error, refetch } = useProject(projectId, userId);
  if (error) return <ErrorMessage message={error.message} onRetry={() => refetch()} />;
  if (!project) return <LoadingSkeleton />;
  if (project.ownerId !== userId) return <EmptyState title="공고 작성자만 지원자를 볼 수 있어요" />;
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">지원자 관리</h1>
      <div className="mt-3 mb-8 flex flex-wrap items-center gap-3">
        <ProjectStatusBadge status={project.status} />
        <p className="text-sm wrap-anywhere text-slate-600">{project.title}</p>
      </div>
      <Applications projectId={projectId} userId={userId} canDecide={isRecruiting(project)} />
    </>
  );
}

/** 작성자와 공고에 맞는 지원서를 조회해 로딩, 재시도, 지원자 없음, 목록 화면으로 나눈다. */
function Applications({
  projectId,
  userId,
  canDecide,
}: {
  projectId: string;
  userId: string;
  canDecide: boolean;
}) {
  const { data: applicants, error, refetch } = useApplicants(projectId, userId);
  if (error) return <ErrorMessage message={error.message} onRetry={() => refetch()} />;
  if (!applicants) return <LoadingSkeleton />;
  if (!applicants.length)
    return (
      <EmptyState title="아직 지원자가 없어요" description="지원서가 도착하면 알림으로 알려드려요." />
    );
  return <ApplicantList applicants={applicants} canDecide={canDecide} />;
}
