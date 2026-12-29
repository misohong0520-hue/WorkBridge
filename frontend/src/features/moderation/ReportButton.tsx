'use client';

/*
 * features/moderation 폴더는 회원 신고 접수와 처리 결과 확인, 관리자의 회원·신고 관리를 담당한다.
 * 이 파일은 다른 회원의 프로필에서 신고 사유를 받아 처리 내역으로 연결한다.
 */

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { useMe } from '@/features/auth/useMe';
import { api } from '@/lib/api';

/** 로그인한 회원이 다른 회원을 볼 때만 신고 폼을 제공한다. 신고가 접수되면 내 신고 목록을 갱신하고 확인 링크를 보여 준다. */
export function ReportButton({ targetId }: { targetId: string }) {
  const { data: me } = useMe();
  const [reason, setReason] = useState('');
  const cache = useQueryClient();
  const report = useMutation({
    // 신고 대상과 사유만 제출한다. 신고자는 서버가 로그인 세션으로 판단한다.
    mutationFn: () => api('/reports', { method: 'POST', body: JSON.stringify({ targetId, reason }) }),
    // 새 신고가 본인 처리 내역에 나타나도록 기존 목록을 최신 상태로 갱신한다.
    onSuccess: () => cache.invalidateQueries({ queryKey: ['moderation', '/me/reports'] }),
  });
  if (!me || me.id === targetId) return null;
  if (report.isSuccess)
    return (
      <p className="text-sm" role="status">
        신고가 접수됐습니다.{' '}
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
          report.mutate();
        }}
      >
        <label className="block">
          신고 사유
          <textarea
            className="field mt-2 min-h-28"
            value={reason}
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
        <Button type="submit" variant="outline" disabled={reason.trim().length < 5 || report.isPending}>
          신고 접수
        </Button>
      </form>
    </details>
  );
}
