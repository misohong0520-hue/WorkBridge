'use client';

/*
 * features/invitations 폴더는 특정 프리랜서에게 공고를 제안하고 답변을 주고받는 기능을 모은다.
 * 이 파일은 보낸 의뢰와 받은 의뢰를 함께 표시하고 수락·거절·취소 후 관련 화면을 갱신한다.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

import { AccessGate } from '@/components/common/AccessGate';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { Button } from '@/components/ui/button';
import { PracticeList } from '@/features/practice/PracticeList';
import { ProfileReminder } from '@/features/profile/components/ProfileReminder';
import { formatProjectDate } from '@/features/projects/manage/project.format';
import { refreshProjects } from '@/features/projects/manage/useProject';
import type { components } from '@/generated/api';
import { api } from '@/lib/api';

type Invitation = components['schemas']['Invitation'];
const statusLabel = {
  PENDING: '답변 대기',
  ACCEPTED: '수락 완료',
  DECLINED: '거절',
  WITHDRAWN: '의뢰 취소',
  EXPIRED: '만료',
};
const actions = {
  accept: {
    label: '의뢰 수락',
    confirm: '수락하고 협의하기',
    description:
      '수락하면 모집이 끝나고 이 프로젝트를 맡게 됩니다. 이후 계약 조건을 협의할 수 있습니다.',
  },
  decline: {
    label: '거절',
    confirm: '의뢰 거절하기',
    description: '거절하면 이 의뢰로는 계약을 시작할 수 없습니다.',
  },
  withdraw: {
    label: '의뢰 취소',
    confirm: '보낸 의뢰 취소하기',
    description:
      '취소하면 상대방에게 알림을 보냅니다. 같은 공고 조건으로 같은 사람에게 다시 보낼 수 없습니다.',
  },
};
type Action = keyof typeof actions;

/** 로그인한 회원의 ID를 의뢰 내역에 넘긴다. 보낸 사람과 받은 사람은 개별 의뢰에서 구별한다. */
export function InvitationList() {
  return <AccessGate>{(me) => <Inbox userId={me.id} />}</AccessGate>;
}

/** 30초마다 내 의뢰 상태를 확인한다. 답변할 의뢰가 남은 회원에게는 프리랜서 프로필 보완 안내도 보여 준다. */
function Inbox({ userId }: { userId: string }) {
  const { data, error, refetch } = useQuery({
    queryKey: ['invitations', userId],
    // 서버가 세션으로 구분한 발신과 수신 내역을 한 번에 가져온다.
    queryFn: ({ signal }) => api<Invitation[]>('/me/invitations', { signal }),
    gcTime: 0,
    refetchInterval: 30000,
  });
  if (error) return <ErrorMessage message={error.message} onRetry={refetch} />;
  if (!data) return <LoadingSkeleton />;
  const history = (
    <PracticeList
      userId={userId}
      view="DIRECT"
      empty={
        !data.length && (
          <EmptyState
            title="아직 주고받은 의뢰가 없습니다"
            description="프리랜서 프로필에서 모집 중인 내 공고를 골라 의뢰할 수 있습니다."
            action={
              <Button asChild>
                <Link href="/freelancers">프리랜서 찾기</Link>
              </Button>
            }
          />
        )
      }
    />
  );
  // 아직 답하지 않은 수신 건이 있는지 확인한다. 내가 보낸 의뢰는 응답 대상으로 세지 않는다.
  const received = data.some((invite) => invite.status === 'PENDING' && invite.freelancerId === userId);
  // 같은 회원도 의뢰마다 보낸 사람과 받은 사람이 달라진다. 각 줄에서 발신자 ID를 비교해 상대 이름을 고르고 대기 중일 때만 처리 버튼을 붙인다.
  return (
    <>
      {received && <ProfileReminder role="FREELANCER" />}
      {history}
      <ul className="space-y-4">
        {data.map((invite) => (
          <li key={invite.id} className="panel space-y-3 p-5">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-primary font-semibold">
                {invite.clientId === userId ? '보낸 의뢰' : '받은 의뢰'}
              </span>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium">
                {statusLabel[invite.status]}
              </span>
              <time className="text-xs text-slate-600 sm:ml-auto" dateTime={invite.createdAt}>
                {formatProjectDate(invite.createdAt)}
              </time>
            </div>
            <h2 className="font-bold wrap-anywhere">
              {invite.status === 'EXPIRED' ? (
                invite.title
              ) : (
                <Link
                  href={'/projects/' + invite.projectId}
                  className="underline-offset-4 hover:underline"
                >
                  {invite.title}
                </Link>
              )}
            </h2>
            <p className="text-sm text-slate-600">
              {invite.clientId === userId
                ? '프리랜서 ' + invite.freelancerName
                : '의뢰인 ' + invite.clientName}
            </p>
            <p className="text-sm leading-6 wrap-anywhere whitespace-pre-wrap">{invite.message}</p>
            {invite.contractId && (
              <Button asChild>
                <Link href={'/contracts/' + invite.contractId}>계약 보기</Link>
              </Button>
            )}
            {invite.status === 'PENDING' && <Decision invite={invite} userId={userId} />}
            {invite.status === 'EXPIRED' && (
              <p className="text-sm text-slate-600">공고가 바뀌었거나 모집이 끝난 의뢰입니다.</p>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

/** 대기 중인 의뢰의 발신자는 취소를, 수신자는 수락·거절을 선택한다. 결정을 확인받고 처리한 뒤 내역을 다시 읽는다. */
function Decision({ invite, userId }: { invite: Invitation; userId: string }) {
  const [choice, setChoice] = useState<Action | null>(null);
  const cache = useQueryClient();
  const router = useRouter();
  const mutation = useMutation({
    // 수락, 거절, 철회 중 선택한 동작을 해당 의뢰의 경로로 보낸다.
    mutationFn: (action: Action) =>
      api<{ contractId: string | null }>('/invitations/' + invite.id + '/' + action, { method: 'POST' }),
    // 의뢰 상태가 바뀐 사실을 알리고 수락으로 계약이 생긴 경우에는 협상 화면으로 연결한다.
    onSuccess: ({ contractId }, action) => {
      toast.success(
        {
          accept: '의뢰를 수락했습니다.',
          withdraw: '의뢰를 취소했습니다.',
          decline: '의뢰를 거절했습니다.',
        }[action],
      );
      // 수락으로 계약이 생기면 모집 상태도 달라지므로 공고 정보를 갱신한 뒤 협상 화면으로 이동한다.
      if (contractId) {
        refreshProjects(cache);
        router.push('/contracts/' + contractId);
      }
    },
    // 현재 화면의 의뢰가 더 이상 유효하지 않은 경우 서버가 알려준 사유를 표시한다.
    onError: (error) => toast.error(error.message),
    // 다른 화면에서 이미 답했거나 발신자가 취소했을 수 있어 실패한 경우에도 최신 의뢰 상태를 확인한다.
    onSettled: () => {
      setChoice(null);
      void cache.invalidateQueries({ queryKey: ['invitations', userId] });
    },
  });
  // 가입 때 선택한 활동과 관계없이 이 의뢰를 누가 보냈는지에 따라 가능한 답변이 달라진다.
  const available: Action[] = invite.clientId === userId ? ['withdraw'] : ['accept', 'decline'];
  return (
    <div className="flex flex-wrap gap-2">
      {available.map((action) => (
        <Button
          key={action}
          variant={action === 'accept' ? 'default' : 'outline'}
          disabled={mutation.isPending}
          onClick={() => setChoice(action)}
        >
          {actions[action].label}
        </Button>
      ))}
      {choice && (
        <ConfirmDialog
          open
          title={actions[choice].label}
          description={actions[choice].description}
          confirmLabel={actions[choice].confirm}
          pending={mutation.isPending}
          destructive={choice !== 'accept'}
          onCancel={() => setChoice(null)}
          onConfirm={() => mutation.mutate(choice)}
        >
          <p className="mt-3 text-sm font-semibold wrap-anywhere">{invite.title}</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
