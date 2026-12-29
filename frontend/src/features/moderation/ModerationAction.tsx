'use client';

/*
 * features/moderation 폴더는 회원 신고 접수와 처리 결과 확인, 관리자의 회원·신고 관리를 담당한다.
 * 이 파일은 목록에서 전달한 대상과 상태에 맞는 조치를 저장하고 이력 조회를 연결한다.
 */

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';

import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Button } from '@/components/ui/button';
import type { components } from '@/generated/api';
import { api, ApiError } from '@/lib/api';

import { ModerationHistory } from './ModerationHistory';

type Status = components['schemas']['Report']['status'];
// 왼쪽은 현재 상태, 오른쪽 배열은 다음에 고를 수 있는 상태다. 종결된 신고는 빈 배열이라 추가 조치 버튼이 없다.
const transitions: Record<Status, Status[]> = {
  RECEIVED: ['REVIEWING'],
  REVIEWING: ['ACTIONED', 'DISMISSED'],
  ACTIONED: ['CLOSED'],
  DISMISSED: ['CLOSED'],
  CLOSED: [],
};
export const labels = {
  RECEIVED: '접수',
  REVIEWING: '검토 시작',
  ACTIONED: '조치 완료',
  DISMISSED: '기각',
  CLOSED: '종결',
  RESTRICT: '이용 제한',
  RESTORE: '제한 해제',
};
type Action = keyof typeof labels;
type Props = {
  userId: string;
  path: string;
  memberName: string;
  memberId: string;
  status?: Status;
  restricted?: boolean;
};

/** 다른 담당자가 상태를 바꿔도 내부 메모가 신고자에게 공개될 결과란으로 넘어가지 않도록 단계별로 입력창을 새로 만든다. */
export function ModerationAction(props: Props) {
  const { path, userId, status, restricted } = props;
  const stage = status ?? (restricted ? 'RESTORE' : 'RESTRICT');
  return (
    <div className="mt-3 space-y-3 border-t pt-4">
      {status !== 'CLOSED' && <Editor key={[userId, path, stage].join(':')} {...props} />}
      <ModerationHistory path={path} userId={userId} stage={stage} labels={labels} />
    </div>
  );
}

/** 신고의 현재 단계와 조치 사유를 함께 저장한다. 권한이나 단계가 달라졌다면 기존 입력을 비우고 화면을 갱신한다. */
function useDecision({ path, userId, status }: Props) {
  const cache = useQueryClient();
  const [reason, setReason] = useState('');
  const [confirming, setConfirming] = useState(false);
  const save = useMutation({
    // 연결이 끊기면 즉시 실패를 알려 저장을 다시 결정하게 한다. 재접속 뒤 예전 조치를 자동 전송하지 않는다.
    networkMode: 'always',
    retry: false,
    gcTime: 0,
    mutationFn: (action: Action) => {
      const body = status
        ? { status: action, expectedStatus: status, reason: reason.trim() }
        : { restricted: action === 'RESTRICT', reason: reason.trim() };
      return api(status ? path : path + '/restriction', { method: 'PATCH', body: JSON.stringify(body) });
    },
    // 상태가 바뀌면 이 입력창이 사라질 수 있으므로 성공과 충돌은 목록 밖에서도 보이는 안내로 전달한다.
    onSettled: async (_, error) => {
      setConfirming(false);
      const denied = error instanceof ApiError && [401, 403].includes(error.status);
      const conflict = error instanceof ApiError && error.status === 409;
      if (error && !denied && !conflict) return;
      setReason('');
      if (!error) toast.success('처리 결과를 기록했습니다.');
      if (conflict) toast.warning('처리 상태가 바뀌었습니다. 최신 상태와 이력을 확인해 주세요.');
      // 성공하면 새 단계로 바뀌면서 이력도 다시 읽는다. 충돌이나 권한 회수로 단계가 그대로라면 직접 갱신한다.
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['moderation'] }),
        error && cache.invalidateQueries({ queryKey: ['history', userId, path] }),
        denied && cache.invalidateQueries({ queryKey: ['me'] }),
      ]);
    },
  });
  return { reason, setReason, confirming, setConfirming, save };
}

/** 신고는 현재 단계에서 허용된 조치만 표시한다. 회원은 대상과 사유를 확인한 뒤에만 제한 여부를 변경한다. */
function Editor(props: Props) {
  const { status, restricted, memberName, memberId } = props;
  const { reason, setReason, confirming, setConfirming, save } = useDecision(props);
  const memberAction = restricted ? 'RESTORE' : 'RESTRICT';
  const actions: Action[] = status ? transitions[status] : [memberAction];
  const customerFacing = status === 'REVIEWING';
  return (
    <>
      <label className="block font-semibold">
        {customerFacing ? '신고자에게 안내할 처리 결과' : '처리 사유 (담당자용)'}
        <textarea
          value={reason}
          maxLength={1000}
          minLength={5}
          disabled={save.isPending}
          onChange={(event) => setReason(event.currentTarget.value)}
          className="field mt-2 min-h-20 font-normal"
          placeholder="5자 이상 입력해 주세요."
        />
      </label>
      {customerFacing && (
        <p className="text-sm text-slate-600">
          조치 완료 또는 기각을 누르면 신고자가 이 내용을 볼 수 있습니다. 개인정보는 제외해 주세요.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {actions.map((action) => (
          <Button
            type="button"
            key={action}
            size="sm"
            variant={action === 'RESTRICT' ? 'destructive' : 'outline'}
            disabled={save.isPending || Array.from(reason.trim()).length < 5}
            onClick={() => (status ? save.mutate(action) : setConfirming(true))}
          >
            {labels[action]}
          </Button>
        ))}
      </div>
      {save.error && (
        <p className="form-error" role="alert">
          {save.error.message}
        </p>
      )}
      {confirming && (
        <ConfirmDialog
          open
          title={restricted ? '이 회원의 제한을 해제할까요?' : '이 회원의 이용을 제한할까요?'}
          description={
            restricted
              ? '회원이 다시 로그인해 서비스를 이용할 수 있습니다.'
              : '이 회원은 모든 기기에서 로그아웃되며 실시간 연결도 종료됩니다.'
          }
          confirmLabel={labels[memberAction] + ' 확인'}
          destructive={!restricted}
          pending={save.isPending}
          onCancel={() => setConfirming(false)}
          onConfirm={() => save.mutate(memberAction)}
        >
          <div className="mt-4 space-y-1 rounded-lg bg-slate-50 p-3 text-sm wrap-anywhere">
            <p className="font-semibold">{memberName}</p>
            <p className="text-slate-600">회원 ID {memberId}</p>
            <p className="mt-3 max-h-32 overflow-y-auto whitespace-pre-wrap">{reason.trim()}</p>
          </div>
        </ConfirmDialog>
      )}
    </>
  );
}
