/*
 * features/moderation은 신고와 회원의 이용 상태를 관리한다.
 * 이 파일은 목록의 한 건에서 공개 결과와 담당자용 조치를 구분하고 회원의 기본 프로필을 연결한다.
 */

import Link from 'next/link';

import { formatDate } from '@/features/contracts/contract.types';
import type { components } from '@/generated/api';

import { ModerationAction } from './ModerationAction';
import { type Path, statuses } from './useModeration';

type Member = components['schemas']['MemberInfo'];
type Report = components['schemas']['Report'];
type Props = {
  path: Path;
  entry: Member | Report;
  userId: string;
  canManageMembers: boolean;
};
const roles = { CLIENT: '의뢰인', FREELANCER: '프리랜서' };

/** 신고 대상이나 회원의 기본 역할에 맞는 프로필로 연결한다. 역할이 없으면 이름만 표시한다. */
function MemberName({ member }: { member: Report['target'] }) {
  const role = member.profile?.role;
  const href = (role === 'CLIENT' ? '/clients/' : '/freelancers/') + encodeURIComponent(member.id);
  return (
    <h2 className="min-w-0 text-base font-semibold wrap-anywhere">
      {role ? (
        <Link href={href} className="text-blue-700 underline-offset-2 hover:underline">
          {member.name}
        </Link>
      ) : (
        member.name
      )}
      <span className="ml-2 text-sm font-normal text-slate-500">
        {role ? roles[role] : '역할 미선택'}
      </span>
    </h2>
  );
}

/** 신고자가 쓴 사유와 처리 결과를 구분한다. 담당자가 비공개로 남긴 메모는 이 화면에 전달되지 않는다. */
function ReportDetails({ report }: { report: Report }) {
  return (
    <>
      <p className="wrap-anywhere whitespace-pre-wrap">{report.reason}</p>
      {report.result && (
        <div className="rounded-lg bg-blue-50 p-3">
          <h3 className="font-semibold">처리 결과</h3>
          <p className="mt-1 wrap-anywhere whitespace-pre-wrap">{report.result}</p>
        </div>
      )}
    </>
  );
}

/** 처리 시각은 한국 시간으로 보여 준다. 내 신고에는 조치 버튼과 내부 이력을 노출하지 않는다. */
export function ModerationCard({ path, entry, userId, canManageMembers }: Props) {
  const report = 'status' in entry ? entry : null;
  const member = 'target' in entry ? entry.target : entry;
  const restriction = 'restriction' in entry ? entry.restriction : null;
  const accountState = restriction ? '이용 제한 중' : '이용 중';
  const admin = path !== '/me/reports';
  return (
    <article className="panel space-y-3 p-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MemberName member={member} />
        <span className="rounded-md bg-slate-100 px-2 py-1 font-semibold">
          {report ? statuses[report.status] : accountState}
        </span>
      </div>
      {admin && <p className="break-all text-slate-600">회원 ID {member.id}</p>}
      <p className="text-xs leading-5 text-slate-600">
        {report ? '신고일' : '가입일'} {formatDate(entry.createdAt)}
        {report && report.status !== 'RECEIVED' && (
          <span className="block">최근 처리 {formatDate(report.updatedAt)}</span>
        )}
        {restriction && <span className="block">제한 시작 {formatDate(restriction.restrictedAt)}</span>}
      </p>
      {report && <ReportDetails report={report} />}
      {path === '/admin/reports' && canManageMembers && (
        <Link
          className="inline-block text-blue-700 underline"
          href={'/admin/members?search=' + encodeURIComponent(member.id)}
        >
          회원 관리에서 보기
        </Link>
      )}
      {admin && member.id !== userId && (
        <ModerationAction
          path={path + '/' + encodeURIComponent(entry.id)}
          status={report?.status}
          restricted={Boolean(restriction)}
          userId={userId}
          memberName={member.name}
          memberId={member.id}
        />
      )}
    </article>
  );
}
