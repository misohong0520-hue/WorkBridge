'use client';

/*
 * features/moderation 폴더는 회원 신고 접수와 처리 결과 확인, 관리자의 회원·신고 관리를 담당한다.
 * 이 파일은 신고 단계나 회원 제한 여부에 맞는 조치와 사유를 저장하고 처리 이력을 보여 준다.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import type { components } from '@/generated/api';
import { api } from '@/lib/api';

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
type Props = { userId: string; path: string; status?: Status; restricted?: boolean };

/** 신고 상태가 있으면 가능한 다음 단계를, 회원이면 이용 제한 또는 해제를 제공한다. 담당자가 펼칠 때만 해당 대상의 처리 이력을 조회한다. */
export function ModerationAction({ path, userId, status, restricted }: Props) {
  const [reason, setReason] = useState('');
  const [show, setShow] = useState(false);
  const cache = useQueryClient();
  const history = useQuery({
    queryKey: ['history', userId, path],
    // 신고나 회원별 처리 이력이 필요할 때만 해당 대상의 이력 경로를 조회한다.
    queryFn: () => api<components['schemas']['AuditRecord'][]>(path + '/history'),
    enabled: show,
    retry: false,
  });
  const save = useMutation({
    // 신고는 다음 상태를, 회원은 제한 여부를 사유와 함께 보낸다.
    mutationFn: (action: Action) =>
      api(status ? path : path + '/restriction', {
        method: 'PATCH',
        body: JSON.stringify(
          status ? { status: action, reason } : { restricted: action === 'RESTRICT', reason },
        ),
      }),
    // 다음 조치에 같은 사유가 남지 않게 비우고 처리 결과와 이력을 함께 다시 읽는다.
    onSuccess: async () => {
      setReason('');
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['moderation'] }),
        cache.invalidateQueries({ queryKey: ['history', userId, path] }),
      ]);
    },
  });
  const actions: Action[] = status ? transitions[status] : [restricted ? 'RESTORE' : 'RESTRICT'];
  // 검토 중인 신고에 내리는 결정은 신고자에게 전달될 수 있어 담당자용 사유와 입력 안내를 구별한다.
  const customerFacing = status === 'REVIEWING';
  return (
    <div className="mt-3 space-y-3 border-t pt-4">
      {!!actions.length && (
        <>
          <label className="block font-semibold">
            {customerFacing ? '신고자에게 안내할 처리 결과' : '처리 사유 (담당자용)'}
            <textarea
              value={reason}
              maxLength={1000}
              minLength={5}
              onChange={(event) => setReason(event.currentTarget.value)}
              className="field mt-2 min-h-20 font-normal"
              placeholder="5자 이상 입력해 주세요."
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {actions.map((action) => (
              <Button
                type="button"
                key={action}
                size="sm"
                variant={action === 'RESTRICT' ? 'destructive' : 'outline'}
                disabled={save.isPending || reason.trim().length < 5}
                onClick={() => save.mutate(action)}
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
          {save.isSuccess && (
            <p className="text-emerald-700" role="status">
              처리 결과를 기록했습니다.
            </p>
          )}
        </>
      )}
      <button
        type="button"
        aria-expanded={show}
        className="font-semibold text-blue-700"
        onClick={() => setShow(!show)}
      >
        처리 이력 {show ? '닫기' : '보기'}
      </button>
      {show && (
        <div>
          {history.isPending && <p role="status">확인 중입니다.</p>}
          {history.error && (
            <p className="form-error" role="alert">
              {history.error.message}
            </p>
          )}
          {history.data?.length === 0 && <p>아직 처리 이력이 없습니다.</p>}
          {history.data?.map((entry) => (
            <div key={entry.id} className="mt-2 space-y-1 rounded-lg bg-slate-50 p-3">
              <p className="font-semibold">
                {labels[entry.action.split(':')[1] as Action]} · {entry.actor.name}
              </p>
              <time className="text-xs text-slate-500">
                {new Date(entry.createdAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}
              </time>
              <p className="break-words whitespace-pre-wrap">{entry.reason}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
