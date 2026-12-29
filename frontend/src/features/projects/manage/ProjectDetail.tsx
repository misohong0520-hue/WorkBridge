'use client';

/*
 * features/projects/manage 폴더는 공고의 작성과 수정부터 게시, 지원 현황 확인과 모집 마감까지 담당한다.
 * 이 파일은 공고 상세 정보에 작성자 관리, 지원, 개인 거래, 계약 전 문의 중 현재 방문자에게 맞는 기능을 연결한다.
 */

import { ArrowLeft, CalendarDays, Clock3, Users } from 'lucide-react';
import Link from 'next/link';

import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { Button } from '@/components/ui/button';
import { ApplicationForm } from '@/features/applications/ApplicationForm';
import { type Me, useMe } from '@/features/auth/useMe';
import { InquiryButton } from '@/features/chat/InquiryButton';
import { PracticeStart } from '@/features/practice-trades/PracticeStart';
import { BookmarkButton } from '@/features/projects/components/BookmarkButton';
import { ProjectStatusBadge } from '@/features/projects/components/ProjectStatusBadge';
import { RelatedProjects } from '@/features/projects/components/RelatedProjects';
import type { Project } from '@/features/projects/project.types';
import { formatCurrency } from '@/utils/currency';
import { isDemoRecord, projectDescription } from '@/utils/demo';

import { OwnerActions } from './OwnerActions';
import { formatProjectDate, isRecruiting } from './project.format';
import { useProject } from './useProject';

/** 세션 확인을 마친 뒤 회원 정보를 공고 조회에 넘긴다. 두 계정으로 진행하는 시연은 예시 계정에만 허용한다. */
export function ProjectDetail({ projectId, paired = false }: { projectId: string; paired?: boolean }) {
  const session = useMe();
  if (session.isPending) return <LoadingSkeleton />;
  if (session.error)
    return <ErrorMessage message={session.error.message} onRetry={() => session.refetch()} />;
  return (
    <div className="mx-auto max-w-5xl px-5 py-10">
      <Link
        href="/projects"
        className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-blue-700"
      >
        <ArrowLeft size={16} aria-hidden /> 프로젝트 목록
      </Link>
      <ProjectInfo
        key={projectId}
        projectId={projectId}
        me={session.data}
        paired={paired && isDemoRecord(session.data?.id ?? '')}
      />
    </div>
  );
}

/** 지정된 예시 공고 중 모집 중이고 연결된 계약이 없는 건은 개인 거래로 지원할 수 있다. 두 계정으로 진행할 때와 일반 공고는 ProjectActions로 보낸다. */
function ProjectInfo({ projectId, me, paired }: { projectId: string; me: Me | null; paired: boolean }) {
  const { data: project, error, refetch } = useProject(projectId, me?.id);
  if (error) return <ErrorMessage message={error.message} onRetry={() => refetch()} />;
  if (!project) return <LoadingSkeleton />;
  // 지원 처리 방식과 관계없이 모집 중인 다른 회원의 공고라면 작성자에게 먼저 문의할 수 있다.
  const canInquire = me?.id !== project.ownerId && !project.contractId && isRecruiting(project);
  return (
    <>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_330px]">
        <article className="panel min-w-0 p-5 sm:p-8">
          <header className="border-b border-slate-200 pb-7">
            <div className="flex flex-wrap items-center gap-2">
              <ProjectStatusBadge status={project.status} />
              <span className="text-sm text-slate-500">{project.category}</span>
              {me?.id !== project.ownerId && (
                <div className="ml-auto">
                  <BookmarkButton project={project} />
                </div>
              )}
            </div>
            <h1 className="mt-5 text-2xl leading-snug font-bold tracking-tight wrap-anywhere sm:text-3xl">
              {project.title}
            </h1>
            <p className="mt-3 text-sm wrap-anywhere text-slate-600">
              <Link href={'/clients/' + project.owner.id} className="font-medium hover:underline">
                {project.owner.name}
              </Link>{' '}
              · {formatProjectDate(project.createdAt)} 등록
            </p>
          </header>
          <div className="mt-7 space-y-7">
            {project.skills.length > 0 && (
              <section>
                <h2 className="mb-3 text-lg font-semibold">필요 기술</h2>
                <ul className="flex flex-wrap gap-2">
                  {project.skills.map((skill) => (
                    <li
                      key={skill}
                      className="rounded-lg bg-slate-100 px-3 py-1.5 text-sm wrap-anywhere text-slate-700"
                    >
                      {skill}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section>
              <h2 className="mb-3 text-lg font-semibold">프로젝트 설명</h2>
              <p className="leading-8 wrap-anywhere whitespace-pre-wrap text-slate-700">
                {projectDescription(project.id, project.description)}
              </p>
            </section>
          </div>
        </article>
        <aside className="panel min-w-0 space-y-6 p-6">
          <div>
            <h2 className="text-sm font-medium text-slate-600">예상 예산</h2>
            <p className="mt-1.5 text-2xl font-bold tracking-tight text-slate-950">
              {project.budget ? formatCurrency(project.budget) : '미정'}
            </p>
          </div>
          <dl className="space-y-4 text-sm">
            {project.startsAt && (
              <DetailRow
                icon={CalendarDays}
                label="모집 시작"
                value={formatProjectDate(project.startsAt)}
              />
            )}
            <DetailRow icon={Clock3} label="작업 기간" value={`${project.duration}일`} />
            {project.estimatedHours != null && (
              <DetailRow icon={Clock3} label="예상 투입" value={`${project.estimatedHours}시간`} />
            )}
            {project.minExperienceYears != null && (
              <DetailRow icon={Users} label="희망 경력" value={`${project.minExperienceYears}년 이상`} />
            )}
            <DetailRow
              icon={CalendarDays}
              label="지원 마감"
              value={formatProjectDate(project.deadline)}
            />
            <DetailRow icon={Users} label="지원자" value={`${project.applicationCount}명`} />
          </dl>
          {!paired && canInquire && /^wb-market-project-(0[1-9]|1[0-9]|2[0-4])$/.test(project.id) ? (
            <PracticeStart
              kind="APPLY"
              targetId={project.id}
              title={project.title}
              amount={project.budget}
              duration={project.duration}
            />
          ) : (
            <ProjectActions project={project} me={me} />
          )}
          {canInquire && <InquiryButton target={{ projectId: project.id }} className="w-full" />}
        </aside>
      </div>
      {project.status !== 'DRAFT' && <RelatedProjects projectId={project.id} userId={me?.id} />}
    </>
  );
}

/** 일정이나 지원자 수처럼 이름과 값이 짝을 이루는 정보를 설명 목록의 한 행으로 표시한다. */
function DetailRow({ icon: Icon, label, value }: { icon: typeof Clock3; label: string; value: string }) {
  return (
    <div className="flex flex-wrap justify-between gap-2">
      <dt className="flex items-center gap-2 text-slate-600">
        <Icon size={16} aria-hidden />
        {label}
      </dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}

/** 작성자에게는 관리 메뉴를 제공한다. 다른 방문자에게는 모집 상태, 계약 및 로그인 여부에 맞춰 다음 행동을 안내한다. */
function ProjectActions({ project, me }: { project: Project; me: Me | null }) {
  if (me?.id === project.ownerId) return <OwnerActions project={project} />;
  if (project.status === 'SCHEDULED')
    return <p className="text-sm text-slate-600">모집 시작일부터 지원할 수 있어요.</p>;
  if (project.contractId)
    return (
      <Button asChild className="w-full">
        <Link href={`/contracts/${project.contractId}`}>내 계약 보기</Link>
      </Button>
    );
  if (!isRecruiting(project))
    return <p className="text-sm text-slate-600">지원이 마감된 프로젝트입니다.</p>;
  const demoProject = isDemoRecord(project.id, project.ownerId);
  if (!me)
    return (
      <Button asChild className="w-full">
        <Link href={`/sign-in?next=/projects/${project.id}`}>로그인하고 지원하기</Link>
      </Button>
    );
  // 실제 회원과 시연용 공고 사이에 일반 지원서가 생기지 않도록 두 쪽이 같은 종류일 때만 계속한다.
  if (demoProject !== isDemoRecord(me.id)) return null;
  if (!me.profile)
    return (
      <Button asChild className="w-full">
        <Link href={'/onboarding?next=/projects/' + project.id}>프로필 등록하기</Link>
      </Button>
    );
  return <ApplicationForm project={project} userId={me.id} />;
}
