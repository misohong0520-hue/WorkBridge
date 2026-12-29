'use client';

/*
 * features/moderation 폴더는 회원 신고 접수와 처리 결과 확인, 관리자의 회원·신고 관리를 담당한다.
 * 이 파일은 다른 회원의 프로필에서 신고를 접수하고 이미 접수된 경우에도 본인 내역으로 연결한다.
 */

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { useMe } from '@/features/auth/useMe';
import { api, ApiError } from '@/lib/api';

/** 다른 회원을 볼 때만 신고 폼을 연다. 신고자나 대상이 바뀌면 이전에 작성한 내용과 접수 결과를 비운다. */
export function ReportButton({ targetId }: { targetId: string }) {
  const { data: me, error } = useMe();
  if (error || !me || me.id === targetId) return null;
  return <ReportForm key={me.id + ':' + targetId} targetId={targetId} />;
}

/** 신고 대상과 사유만 제출한다. 중복 접수는 이미 제출한 신고의 진행 상황을 확인하도록 안내한다. */
function ReportForm({ targetId }: { targetId: string }) {
  const [reason, setReason] = useState('');
  const cache = useQueryClient();
  const report = useMutation({
    // 연결이 끊겼을 때 작성한 신고가 다른 계정에서 다시 전송되지 않도록 자동 재시도를 끈다.
    networkMode: 'always',
    retry: false,
    gcTime: 0,
    mutationFn: () =>
      api('/reports', { method: 'POST', body: JSON.stringify({ targetId, reason: reason.trim() }) }),
    // 새 신고가 본인 처리 내역에 나타나도록 기존 목록을 최신 상태로 갱신한다.
    onSuccess: () => cache.invalidateQueries({ queryKey: ['moderation', '/me/reports'] }),
  });
  const pendingReport = report.error instanceof ApiError && report.error.code === 'REPORT_PENDING';
  if (report.isSuccess || pendingReport)
    return (
      <p className="text-sm" role="status">
        {pendingReport ? '이 회원에 대한 신고가 이미 접수되어 있습니다.' : '신고가 접수됐습니다.'}{' '}
        <Link href="/me/reports" className="text-blue-700 underline">
          처리 내역 보기
        </Link>
      </p>
    );
  return (
    <details className="max-w-lg text-sm">
      <summary className="cursor-pointer text-slate-600">회원 신고</summary>
      <form
        className="mt-4 space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!report.isPending && Array.from(reason.trim()).length >= 5) report.mutate();
        }}
      >
        <label className="block">
          신고 사유
          <textarea
            className="field mt-2 min-h-28"
            value={reason}
            disabled={report.isPending}
            onChange={(event) => setReason(event.currentTarget.value)}
            minLength={5}
            maxLength={1000}
            placeholder="확인이 필요한 내용을 5자 이상 적어 주세요. 연락처나 결제 정보는 제외해 주세요."
            required
          />
        </label>
        {report.error && (
          <p role="alert" className="form-error">
            {report.error.message}
          </p>
        )}
        <Button
          type="submit"
          variant="outline"
          disabled={Array.from(reason.trim()).length < 5 || report.isPending}
        >
          신고 접수
        </Button>
      </form>
    </details>
  );
}
