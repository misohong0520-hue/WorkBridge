'use client';

/*
 * features/direct-invitations 폴더는 특정 프리랜서에게 공고를 제안하고 답변을 주고받는 기능을 모은다.
 * 이 파일은 프리랜서 프로필에서 고른 공고의 버전과 의뢰문을 보관하고 확인한 조건으로만 발송한다.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type SubmitEvent, useId, useState } from 'react';
import { toast } from 'sonner';

import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { Button } from '@/components/ui/button';
import { useMe } from '@/features/auth/useMe';
import { ProfileReminder } from '@/features/profile/components/ProfileReminder';
import { getMyProjects } from '@/features/projects/manage/project.api';
import { isRecruiting } from '@/features/projects/manage/project.format';
import type { Project } from '@/features/projects/project.types';
import { api, ApiError } from '@/lib/api';
import { formatCurrency } from '@/utils/currency';
import { isDemoRecord } from '@/utils/demo';

import { InvitationTerms } from './InvitationTerms';

const maxMessageLength = 1000;
type ProjectChoice = Pick<Project, 'id' | 'version'>;

/** 받는 사람이 본인이거나 양쪽 중 한쪽이 예시 계정이면 이 의뢰 버튼은 숨긴다. 그 외에는 로그인 및 프로필 상태에 맞춰 다음 단계를 안내한다. */
export function DirectInviteButton({ freelancerId }: { freelancerId: string }) {
  const { data: me, isPending, error, refetch } = useMe();
  const [open, setOpen] = useState(false);
  if (isPending || isDemoRecord(freelancerId)) return null;
  if (error) return <ErrorMessage message={error.message} onRetry={refetch} />;
  if (!me)
    return (
      <Button asChild>
        <Link href={'/sign-in?next=' + encodeURIComponent('/freelancers/' + freelancerId)}>
          로그인하고 직접 의뢰하기
        </Link>
      </Button>
    );
  if (me.id === freelancerId || isDemoRecord(me.id)) return null;
  if (!me.profile)
    return (
      <Button asChild variant="secondary">
        <Link href={'/onboarding?next=' + encodeURIComponent('/freelancers/' + freelancerId)}>
          프로필 등록하고 의뢰하기
        </Link>
      </Button>
    );
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Button
          type="button"
          variant={open ? 'outline' : 'default'}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <Send aria-hidden />
          {open ? '의뢰 작성 닫기' : '직접 의뢰하기'}
        </Button>
        <Link className="text-primary text-sm font-semibold hover:underline" href="/invitations">
          직접 의뢰 내역
        </Link>
      </div>
      <InviteForm
        key={me.id + ':' + freelancerId}
        open={open}
        userId={me.id}
        freelancerId={freelancerId}
      />
    </div>
  );
}

/** 사용자가 선택한 버전의 금액과 일정을 보여 준다. 긴 작업 설명은 필요할 때 펼쳐 확인한다. */
function ProjectTerms({ project }: { project: Project }) {
  return (
    <div className="rounded-xl border bg-white p-4 leading-6 wrap-anywhere" aria-live="polite">
      <p className="font-semibold">{project.title}</p>
      <InvitationTerms terms={project} version={project.version} />
      <details className="mt-2">
        <summary className="cursor-pointer font-semibold">작업 범위 확인</summary>
        <p className="mt-1 whitespace-pre-wrap">{project.description}</p>
      </details>
    </div>
  );
}

/** 발송에 성공하면 내역으로 이동한다. 실패하면 공고 조건을 다시 확인할 수 있게 목록을 갱신한다. */
function useSendInvitation(userId: string, freelancerId: string) {
  const router = useRouter();
  const cache = useQueryClient();
  return useMutation({
    // 의뢰할 프리랜서와 공고를 연결하고 메시지를 함께 보낸다.
    mutationFn: ({ project, message }: { project: ProjectChoice; message: string }) =>
      api<{ id: string }>('/invitations', {
        method: 'POST',
        body: JSON.stringify({
          freelancerId,
          projectId: project.id,
          // 작성 중 공고 조건이 달라졌는지 서버가 판별할 수 있도록 목록에서 본 버전을 함께 보낸다.
          projectVersion: project.version,
          message,
        }),
      }),
    // 의뢰 목록을 다시 조회해 방금 보낸 요청을 반영한다.
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['invitations', userId] });
      toast.success('직접 의뢰를 보냈습니다.');
      router.push('/invitations');
    },
    // 서버가 거절한 원인이 공고 변경이나 모집 종료일 수 있어 선택 가능한 공고를 다시 조회한다.
    onError: () => {
      void cache.invalidateQueries({ queryKey: ['projects', 'mine', userId] });
    },
  });
}

/** 공고 선택과 의뢰문을 따로 기억해 목록을 다시 읽거나 작성창을 접어도 의뢰문은 유지한다. */
function InviteForm({
  open,
  userId,
  freelancerId,
}: {
  open: boolean;
  userId: string;
  freelancerId: string;
}) {
  const hintId = useId();
  const [choice, setChoice] = useState<ProjectChoice>();
  const [message, setMessage] = useState('');
  const projects = useQuery({
    queryKey: ['projects', 'mine', userId],
    enabled: open,
    retry: false,
    // 다른 회원의 공고를 의뢰에 연결하지 않도록 본인이 등록한 프로젝트에서 선택한다.
    queryFn: ({ signal }) => getMyProjects(signal),
  });
  const send = useSendInvitation(userId, freelancerId);
  if (!open) return null;
  if (projects.error)
    return <ErrorMessage message={projects.error.message} onRetry={projects.refetch} />;
  if (!projects.data) return <LoadingSkeleton />;
  // 모집이 끝났거나 별도로 준비된 예시 공고는 일반 회원 간 의뢰 목록에서 제외한다.
  const available = projects.data.filter(
    (p) => p.ownerId === userId && isRecruiting(p) && !isDemoRecord(p.id, p.ownerId),
  );
  // 같은 공고라도 버전이 다르면 선택을 비워 새 조건을 확인해야만 발송할 수 있게 한다.
  const selected = choice && available.find((p) => p.id === choice.id && p.version === choice.version);
  const changed = choice && !selected;
  const busy = send.isPending || send.isSuccess;
  const content = message.trim();
  const canSend = !!selected && !!content && !busy && !projects.isFetching;

  /** 목록의 순서가 바뀌어도 사용자가 직접 고른 공고의 번호와 버전만 남긴다. */
  function chooseProject(id: string) {
    const project = available.find((p) => p.id === id);
    if (send.isError) send.reset();
    setChoice(project && { id: project.id, version: project.version });
  }

  /** 작성 중 마감 시각을 지났다면 선택지를 갱신하고, 유효하면 선택 당시 버전과 공백을 정리한 문구만 보낸다. */
  function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canSend || !choice || !selected) return;
    if (!isRecruiting(selected)) return void projects.refetch();
    send.mutate({ project: choice, message: content });
  }
  return (
    <form className="mt-5 space-y-4 rounded-xl bg-slate-50 p-4 text-sm" onSubmit={submit}>
      <ProfileReminder role="CLIENT" />
      <div>
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <label htmlFor={hintId + '-project'} className="font-semibold">
            모집 중인 프로젝트
          </label>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy || projects.isFetching}
            onClick={() => void projects.refetch()}
          >
            공고 목록 새로고침
          </Button>
        </div>
        <select
          id={hintId + '-project'}
          className="field mt-2 w-full min-w-0 bg-white"
          name="projectId"
          required
          disabled={busy || projects.isFetching || !available.length}
          value={selected?.id ?? ''}
          onChange={(event) => chooseProject(event.target.value)}
        >
          <option value="" disabled>
            공고 선택
          </option>
          {available.map((p) => (
            <option value={p.id} key={p.id}>
              {p.title} · {formatCurrency(p.budget)} · {p.duration}일
            </option>
          ))}
        </select>
      </div>
      {changed && (
        <p className="text-red-700" role="alert">
          선택한 공고의 조건이 바뀌었거나 모집이 끝났어요. 공고를 다시 선택해 주세요.
        </p>
      )}
      {!available.length && (
        <p className="leading-6">
          모집 중인 프로젝트가 있어야 의뢰할 수 있어요.{' '}
          <Link href="/projects/new" className="text-primary font-semibold underline">
            프로젝트 등록하기
          </Link>
        </p>
      )}
      {selected && <ProjectTerms project={selected} />}
      <label className="block font-semibold">
        의뢰 내용
        <textarea
          className="field mt-2 min-h-28 w-full bg-white font-normal"
          required
          disabled={busy}
          aria-invalid={!!message && !content}
          aria-describedby={hintId}
          maxLength={maxMessageLength}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          name="message"
          placeholder="함께하고 싶은 이유와 요청할 작업을 알려 주세요."
        />
      </label>
      <div id={hintId} className="flex flex-wrap justify-between gap-2 text-slate-600">
        {message && !content && (
          <span role="alert" className="text-red-700">
            공백 외에 의뢰 내용을 입력해 주세요.
          </span>
        )}
        <span className="ml-auto">
          {message.length.toLocaleString('ko-KR')} / {maxMessageLength.toLocaleString('ko-KR')}자
        </span>
      </div>
      <p className="leading-6 text-slate-600">
        상대방이 수락하면 이 공고의 모집을 마치고 다른 대기 중인 지원자는 자동 거절됩니다. 공고를
        수정하면 보낸 의뢰가 만료됩니다.
      </p>
      {send.error && !changed && (
        <p className="text-red-700" role="alert">
          {send.error instanceof ApiError
            ? send.error.message
            : '전송 결과를 확인하지 못했습니다. 직접 의뢰 내역을 확인한 뒤 다시 시도해 주세요.'}
        </p>
      )}
      <Button type="submit" disabled={!canSend}>
        {send.isPending ? '보내는 중…' : '의뢰 보내기'}
      </Button>
    </form>
  );
}
