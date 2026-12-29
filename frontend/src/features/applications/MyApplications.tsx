'use client';

/*
 * features/applications 폴더는 지원서 제출과 공고별 심사, 지원 결과 확인을 담당한다.
 * 이 파일은 내가 보낸 지원서와 개인 거래 내역에서 해당 공고와 계약을 다시 열 수 있게 한다.
 */

import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';

import { AccessGate } from '@/components/common/AccessGate';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { Button } from '@/components/ui/button';
import { PracticeList } from '@/features/practice-trades/PracticeList';
import { ProjectStatusBadge } from '@/features/projects/components/ProjectStatusBadge';
import { formatProjectDate } from '@/features/projects/manage/project.format';
import type { Application } from '@/features/projects/project.types';
import { formatCurrency } from '@/utils/currency';

import { ApplicationStatusBadge } from './ApplicationStatusBadge';
import { useMyApplications } from './useApplications';

/** 로그인한 회원의 ID를 받아 첫 활동으로 무엇을 골랐든 이 계정에서 제출한 지원서를 찾는다. */
export function MyApplications() {
  return (
    <div className="mx-auto max-w-4xl px-5 py-10">
      <h1 className="mb-7 text-3xl font-bold tracking-tight">내 지원 내역</h1>
      <AccessGate role="FREELANCER">{(me) => <Applications userId={me.id} />}</AccessGate>
    </div>
  );
}

/** 내 지원서를 읽어 개인 거래 목록 아래에 배치한다. 양쪽에 내역이 없을 때 쓸 탐색 링크도 전달한다. */
function Applications({ userId }: { userId: string }) {
  const { data: applications, error, refetch } = useMyApplications(userId);
  if (error) return <ErrorMessage message={error.message} onRetry={() => refetch()} />;
  if (!applications) return <LoadingSkeleton />;
  const history = (
    <PracticeList
      userId={userId}
      view="APPLY"
      empty={
        !applications.length && (
          <EmptyState
            title="아직 지원한 프로젝트가 없어요"
            action={
              <Button asChild>
                <Link href="/projects">프로젝트 찾아보기</Link>
              </Button>
            }
          />
        )
      }
    />
  );
  return (
    <>
      {history}
      <ol className="space-y-4">
        {applications.map((application) => (
          <ApplicationSummary key={application.id} application={application} />
        ))}
      </ol>
    </>
  );
}

/** 공고 상태와 지원 결과를 나란히 보여 주고, 제안 본문과 전달받은 미선정 사유 또는 계약 링크를 제공한다. */
function ApplicationSummary({ application }: { application: Application }) {
  return (
    <li className="panel p-5 sm:p-7">
      <div className="flex flex-wrap items-center gap-2">
        <ApplicationStatusBadge status={application.status} />
        <ProjectStatusBadge status={application.project.status} />
        <span className="ml-auto text-xs text-slate-500">
          {formatProjectDate(application.createdAt)} 지원
        </span>
      </div>
      <h2 className="mt-4 text-xl font-bold wrap-anywhere">
        <Link className="hover:text-blue-700" href={`/projects/${application.project.id}`}>
          {application.project.title}
        </Link>
      </h2>
      <p className="mt-2 text-sm text-slate-600">
        제안 금액 <strong className="text-slate-900">{formatCurrency(application.amount)}</strong>
        <span className="mx-3 text-slate-300">|</span>작업 기간{' '}
        <strong className="text-slate-900">{application.duration}일</strong>
      </p>
      <details className="mt-5 text-sm">
        <summary className="cursor-pointer font-semibold text-slate-600">제안 내용 보기</summary>
        <p className="mt-3 leading-6 wrap-anywhere whitespace-pre-wrap text-slate-700">
          {application.message}
        </p>
      </details>
      {application.rejectionReason && (
        <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm wrap-anywhere text-slate-700">
          미선정 사유 · {application.rejectionReason}
        </p>
      )}
      {application.contractId && (
        <Button asChild className="mt-5">
          <Link href={`/contracts/${application.contractId}`}>
            계약 확인 <ArrowUpRight size={16} aria-hidden />
          </Link>
        </Button>
      )}
    </li>
  );
}
