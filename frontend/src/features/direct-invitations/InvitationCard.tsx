'use client';

/*
 * features/direct-invitations는 회원 간 직접 의뢰와 답변을 관리한다.
 * 목록에서 받은 의뢰 한 건의 조건과 결과를 표시하고 당사자의 결정을 확인한 뒤 서버로 전송한다.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { formatProjectDate } from '@/features/projects/manage/project.format';
import { refreshProjects } from '@/features/projects/manage/useProject';
import type { components } from '@/generated/api';
import { api } from '@/lib/api';

import { InvitationTerms } from './InvitationTerms';

type Invitation = components['schemas']['Invitation'];
export const statusLabel = {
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

const expirationMessage = {
  PROJECT_UNAVAILABLE: '공고가 삭제되어 더 이상 답변할 수 없습니다.',
  PROJECT_CHANGED: '발송 후 공고 조건이 바뀌어 이 의뢰가 만료되었습니다.',
  RECRUITMENT_ENDED: '공고 모집이 끝나 이 의뢰가 만료되었습니다.',
  APPLICATION_REJECTED: '같은 공고의 지원서가 거절되어 이 의뢰에 답변할 수 없습니다.',
};

/** 가입할 때 고른 역할과 관계없이 의뢰마다 상대방을 확인한다. 삭제된 공고의 링크와 만료된 조건은 표시하지 않는다. */
export function InvitationCard({ invite, userId }: { invite: Invitation; userId: string }) {
  const sent = invite.clientId === userId;
  return (
    <li className="panel space-y-3 p-5 wrap-anywhere">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold text-primary">{sent ? '보낸 의뢰' : '받은 의뢰'}</span>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium">
          {statusLabel[invite.status]}
        </span>
        <time className="text-xs text-slate-600 sm:ml-auto" dateTime={invite.createdAt}>
          발송 {formatProjectDate(invite.createdAt)}
        </time>
      </div>
      <h2 className="font-bold">
        {invite.projectAvailable ? (
          <Link href={'/projects/' + invite.projectId} className="underline-offset-4 hover:underline">
            {invite.title}
          </Link>
        ) : (
          invite.title
        )}
      </h2>
      <p className="text-sm text-slate-600">
        {sent ? '프리랜서 ' + invite.freelancerName : '의뢰인 ' + invite.clientName}
      </p>
      <p className="text-sm leading-6 whitespace-pre-wrap">{invite.message}</p>
      {invite.terms && (
        <div className="rounded-xl bg-slate-50 px-4 py-3">
          <InvitationTerms terms={invite.terms} version={invite.projectVersion} />
        </div>
      )}
      {invite.respondedAt && (
        <p className="text-xs text-slate-600">
          처리일 <time dateTime={invite.respondedAt}>{formatProjectDate(invite.respondedAt)}</time>
        </p>
      )}
      {invite.contractId && (
        <Button asChild>
          <Link href={'/contracts/' + invite.contractId}>계약 보기</Link>
        </Button>
      )}
      {invite.status === 'PENDING' && <Decision invite={invite} userId={userId} />}
      {invite.expirationReason && (
        <p className="text-sm text-slate-600">{expirationMessage[invite.expirationReason]}</p>
      )}
    </li>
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
      return cache.invalidateQueries({ queryKey: ['invitations', userId] });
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
          onClick={() => {
            mutation.reset();
            setChoice(action);
          }}
        >
          {actions[action].label}
        </Button>
      ))}
      {mutation.error && (
        <p className="w-full text-sm text-red-700" role="alert">
          {mutation.error.message}
        </p>
      )}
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
          {invite.terms && <InvitationTerms terms={invite.terms} version={invite.projectVersion} />}
        </ConfirmDialog>
      )}
    </div>
  );
}
