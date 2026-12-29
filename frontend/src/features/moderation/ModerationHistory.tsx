/*
 * features/moderation은 회원 신고와 관리자 조치를 맡는다.
 * 이 파일은 조치 화면에서 펼친 회원이나 신고 한 건의 담당자 기록만 받아 시간순으로 보여 준다.
 */

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { ErrorMessage } from '@/components/common/ErrorMessage';
import type { components } from '@/generated/api';
import { api, ApiError } from '@/lib/api';

type Props = {
  path: string;
  userId: string;
  stage: string;
  labels: Record<string, string>;
};

/** 이력을 펼칠 때 조회를 시작하고 닫으면 요청과 이전 기록을 정리한다. 조치 단계가 바뀌어도 펼침 상태는 유지한다. */
export function ModerationHistory(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        className="py-2 font-semibold text-blue-700"
        onClick={() => setOpen(!open)}
      >
        처리 이력 {open ? '닫기' : '보기'}
      </button>
      {open && <HistoryList {...props} />}
    </div>
  );
}

/** 담당자와 대상, 단계별로 이력을 다시 읽는다. 갱신이 실패하면 이전 기록도 화면에서 숨긴다. */
function HistoryList({ userId, path, stage, labels }: Props) {
  const cache = useQueryClient();
  const { data, error, refetch } = useQuery({
    queryKey: ['history', userId, path, stage],
    // 대상을 바꾸거나 이력을 닫으면 진행 중인 요청도 취소한다.
    queryFn: ({ signal }) => api<components['schemas']['AuditRecord'][]>(path + '/history', { signal }),
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchInterval: 60_000,
    retry: false,
  });
  const denied = error instanceof ApiError && [401, 403].includes(error.status);
  // 이력을 보고 있는 도중 권한이 사라지면 다른 관리 화면에 남아 있는 목록과 로그인 정보도 확인한다.
  useEffect(() => {
    if (!denied) return;
    void cache.invalidateQueries({ queryKey: ['me'] });
    void cache.invalidateQueries({ queryKey: ['moderation'] });
  }, [denied, cache]);

  if (error)
    return <ErrorMessage message={error.message} onRetry={denied ? undefined : () => refetch()} />;
  if (!data) return <p role="status">확인 중입니다.</p>;
  if (!data.length) return <p>아직 처리 이력이 없습니다.</p>;
  return (
    <ol className="mt-2 space-y-2" aria-label="최근 처리 이력">
      {data.map((entry) => (
        <li key={entry.id} className="space-y-1 rounded-lg bg-slate-50 p-3 wrap-anywhere">
          <p className="font-semibold">
            {labels[entry.action.split(':')[1]] ?? '기타 조치'} · {entry.actor.name}
          </p>
          <time dateTime={entry.createdAt} className="text-xs text-slate-500">
            {new Date(entry.createdAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}
          </time>
          <p className="whitespace-pre-wrap">{entry.reason}</p>
        </li>
      ))}
    </ol>
  );
}
