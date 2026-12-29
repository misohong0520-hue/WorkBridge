'use client';

/*
 * features/projects/manage 폴더는 공고의 작성과 수정부터 게시, 지원 현황 확인과 모집 마감까지 담당한다.
 * 이 파일은 내가 등록한 공고를 한곳에서 보고 이어 쓰기, 지원자 검토, 계약 확인으로 이동하게 한다.
 */

import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Plus } from 'lucide-react';
import Link from 'next/link';

import { AccessGate } from '@/components/common/AccessGate';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { Button } from '@/components/ui/button';
import { ProjectStatusBadge } from '@/features/projects/components/ProjectStatusBadge';
import type { Project } from '@/features/projects/project.types';
import { formatCurrency } from '@/utils/currency';

import { getMyProjects } from './project.api';
import { formatProjectDate } from './project.format';

/** 접근 확인을 마친 회원에게 공고 등록 링크와 본인이 작성한 프로젝트 목록을 제공한다. */
export function MyProjects() {
  return (
    <div className="mx-auto max-w-4xl px-5 py-10">
      <AccessGate role="CLIENT">
        {(me) => (
          <>
            <div className="mb-7 flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-3xl font-bold tracking-tight">내 프로젝트</h1>
              <Button asChild>
                <Link href="/projects/new">
                  <Plus size={16} aria-hidden />
                  프로젝트 등록
                </Link>
              </Button>
            </div>
            <ProjectList userId={me.id} />
          </>
        )}
      </AccessGate>
    </div>
  );
}

/** 회원별로 작성한 공고를 조회하고 로딩, 조회 실패, 등록 내역이 없는 경우를 구분해 안내한다. */
function ProjectList({ userId }: { userId: string }) {
  const {
    data: projects,
    error,
    refetch,
  } = useQuery({
    queryKey: ['projects', 'mine', userId],
    // 본인이 작성한 공고는 공개 탐색 결과와 상태 범위가 달라 내 공고 전용 경로로 요청한다.
    queryFn: ({ signal }) => getMyProjects(signal),
  });
  if (error) return <ErrorMessage message={error.message} onRetry={() => refetch()} />;
  if (!projects) return <LoadingSkeleton />;
  if (!projects.length)
    return (
      <EmptyState
        title="등록한 프로젝트가 없어요"
        description="새 프로젝트를 등록하고 함께할 프리랜서를 모집해 보세요."
      />
    );
  return (
    <ul className="space-y-4">
      {projects.map((project) => (
        <ProjectRow key={project.id} project={project} />
      ))}
    </ul>
  );
}

/** 공고 한 건의 조건과 상태를 요약한다. 초안은 편집으로, 나머지는 지원자 관리로 연결하고 계약이 있으면 바로 가기를 추가한다. */
function ProjectRow({ project }: { project: Project }) {
  const path = `/projects/${project.id}`;
  const draft = project.status === 'DRAFT';
  return (
    <li className="panel p-5 sm:p-7">
      <div className="flex flex-wrap items-center gap-3 text-sm text-slate-500">
        <ProjectStatusBadge status={project.status} />
        <span>{project.category}</span>
        <span className="ml-auto text-xs">{formatProjectDate(project.createdAt)} 등록</span>
      </div>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-5">
        <div className="min-w-0">
          <h2 className="text-xl font-bold wrap-anywhere">
            <Link href={path} className="hover:text-blue-700">
              {project.title}
            </Link>
          </h2>
          <p className="mt-2 text-sm leading-6 break-keep text-slate-600">
            {project.budget ? formatCurrency(project.budget) : '예산 미정'} · {project.duration}일 ·
            지원자 {project.applicationCount}명
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {project.contractId && (
            <Button asChild variant="outline">
              <Link href={`/contracts/${project.contractId}`}>계약 확인</Link>
            </Button>
          )}
          <Button variant="outline" asChild>
            <Link href={path + (draft ? '/edit' : '/applicants')}>
              {draft ? '이어서 작성' : '지원자 관리'}
              <ArrowUpRight size={16} aria-hidden />
            </Link>
          </Button>
        </div>
      </div>
    </li>
  );
}
