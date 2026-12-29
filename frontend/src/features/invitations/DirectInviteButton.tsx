'use client';

/*
 * features/invitations 폴더는 특정 프리랜서에게 공고를 제안하고 답변을 주고받는 기능을 모은다.
 * 이 파일은 프리랜서 프로필에서 모집 중인 내 공고를 선택해 직접 의뢰를 보낼 수 있게 한다.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';

import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { Button } from '@/components/ui/button';
import { useMe } from '@/features/auth/useMe';
import { ProfileReminder } from '@/features/profile/components/ProfileReminder';
import { getMyProjects } from '@/features/projects/manage/project.api';
import { formatCurrency, isRecruiting } from '@/features/projects/manage/project.format';
import type { Project } from '@/features/projects/project.types';
import { api } from '@/lib/api';
import { isDemoRecord } from '@/utils/demo';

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
      {open && <InviteForm key={me.id + freelancerId} userId={me.id} freelancerId={freelancerId} />}
    </div>
  );
}

/** 내 공고 중 모집 중인 일반 공고만 남긴다. 수신자와 공고 버전을 함께 보내고 성공하면 직접 의뢰 내역으로 이동한다. */
function InviteForm({ userId, freelancerId }: { userId: string; freelancerId: string }) {
  const router = useRouter();
  const cache = useQueryClient();
  const projects = useQuery({
    queryKey: ['projects', 'mine', userId],
    // 다른 회원의 공고를 의뢰에 연결하지 않도록 본인이 등록한 프로젝트에서 선택한다.
    queryFn: ({ signal }) => getMyProjects(signal),
  });
  const send = useMutation({
    // 의뢰할 프리랜서와 공고를 연결하고 메시지를 함께 보낸다.
    mutationFn: ({ project, message }: { project: Project; message: string }) =>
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
      void projects.refetch();
    },
  });
  if (projects.error)
    return <ErrorMessage message={projects.error.message} onRetry={projects.refetch} />;
  if (!projects.data) return <LoadingSkeleton />;
  // 모집이 끝났거나 별도로 준비된 예시 공고는 일반 회원 간 의뢰 목록에서 제외한다.
  const available = projects.data.filter((p) => isRecruiting(p) && !isDemoRecord(p.id, p.ownerId));
  if (!available.length)
    return (
      <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm leading-6">
        모집 중인 프로젝트가 있어야 의뢰할 수 있어요.{' '}
        <Link href="/projects/new" className="text-primary font-semibold underline">
          프로젝트 등록하기
        </Link>
      </p>
    );
  /** 제출한 ID가 현재 선택 목록에 있는지 확인한 뒤 의뢰문의 양끝 공백을 뺀다. 이미 전송 중이면 다시 보내지 않는다. */
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    // 폼이 보낸 ID로 현재 선택 가능한 공고를 다시 찾아 해당 공고의 최신 입력값을 쓴다.
    const project = available.find((row) => row.id === form.get('projectId'));
    if (!project || send.isPending) return;
    send.mutate({ project, message: String(form.get('message') ?? '').trim() });
  }
  return (
    <form className="mt-5 space-y-4 rounded-xl bg-slate-50 p-4 text-sm" onSubmit={submit}>
      <ProfileReminder role="CLIENT" />
      <label className="block font-semibold">
        모집 중인 프로젝트
        <select className="field mt-2 w-full bg-white" name="projectId" required defaultValue="">
          <option value="" disabled>
            공고 선택
          </option>
          {available.map((p) => (
            <option value={p.id} key={p.id}>
              {p.title} · {formatCurrency(p.budget)} · {p.duration}일
            </option>
          ))}
        </select>
      </label>
      <label className="block font-semibold">
        의뢰 내용
        <textarea
          className="field mt-2 min-h-28 w-full bg-white font-normal"
          required
          maxLength={1000}
          name="message"
          placeholder="함께하고 싶은 이유와 요청할 작업을 알려 주세요."
        />
      </label>
      <p className="leading-6 text-slate-600">
        상대방이 수락하면 이 공고의 모집을 마치고 다른 대기 중인 지원자는 자동 거절됩니다. 공고를
        수정하면 보낸 의뢰가 만료됩니다.
      </p>
      {send.error && (
        <p className="text-red-700" role="alert">
          {send.error.message}
        </p>
      )}
      <Button type="submit" disabled={send.isPending}>
        {send.isPending ? '보내는 중…' : '의뢰 보내기'}
      </Button>
    </form>
  );
}
