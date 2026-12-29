'use client';

/*
 * features/practice-trades 폴더는 예시 상대와 진행하는 거래를 회원별 개인 기록으로 관리한다.
 * 이 파일은 예시 공고 지원이나 직접 의뢰를 시작할 때 진행 중인 거래를 찾고 새 제안을 받는다.
 */

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { FormField } from '@/components/common/FormField';
import { Button } from '@/components/ui/button';
import { withNext } from '@/features/auth/redirect';
import { useMe } from '@/features/auth/useMe';

import {
  type Practice,
  practiceKey,
  practiceList,
  practicePath,
  practicePost,
  practiceStatus,
} from './practice';

type Target = Pick<Practice, 'kind' | 'targetId' | 'title' | 'amount' | 'duration'>;

/** 현재 회원과 대상 ID를 비교하고 직접 의뢰는 지정된 예시 프리랜서만 허용한다. 로그인 전에는 현재 경로로 돌아올 링크를 제공한다. */
export function PracticeStart(target: Target) {
  const { data: me, isPending, error, refetch } = useMe();
  const path = usePathname();
  if (isPending) return <Button disabled>계정 확인 중…</Button>;
  if (error)
    return (
      <Button variant="outline" onClick={() => refetch()}>
        계정 다시 확인
      </Button>
    );
  if (me?.id === target.targetId) return null;
  if (target.kind === 'DIRECT' && !/^wb-market-freelancer-(0[1-9]|1[0-9]|20)$/.test(target.targetId))
    return null;
  const direct = target.kind === 'DIRECT';
  if (!me)
    return (
      <Button asChild className={direct ? '' : 'w-full'}>
        <Link href={withNext('/sign-in', path)}>
          {direct ? '로그인하고 직접 의뢰하기' : '로그인하고 지원하기'}
        </Link>
      </Button>
    );
  return <PracticeEntry key={me.id} target={target} userId={me.id} />;
}

/** 같은 종류와 대상의 거래 중 후기가 끝나지 않은 건이 있으면 이어서 진행하도록 안내한다. 없을 때만 새 제안 폼을 연다. */
function PracticeEntry({ userId, target }: { userId: string; target: Target }) {
  const [expanded, setExpanded] = useState(false);
  const trades = useQuery(practiceList(userId));
  // 같은 대상이라도 지원과 직접 의뢰를 구분한다. 후기까지 마친 거래는 이어서 진행할 필요가 없다.
  const current = trades.data?.find(
    (trade) =>
      trade.kind === target.kind && trade.targetId === target.targetId && trade.status !== 'REVIEWED',
  );
  if (trades.isPending) return <Button disabled>진행 중인 거래 확인 중…</Button>;
  if (trades.error)
    return (
      <Button variant="outline" onClick={() => trades.refetch()}>
        계약 다시 확인
      </Button>
    );
  if (current)
    return (
      <div className="space-y-2">
        <p className="text-sm text-blue-900">{practiceStatus(current)}</p>
        <Button asChild>
          <Link href={practicePath(current.id)}>내 계약 보기</Link>
        </Button>
      </div>
    );
  if (expanded) return <Proposal target={target} userId={userId} close={() => setExpanded(false)} />;
  return (
    <Button
      size={target.kind === 'APPLY' ? 'lg' : 'default'}
      className={target.kind === 'APPLY' ? 'w-full' : ''}
      onClick={() => setExpanded(true)}
    >
      {target.kind === 'APPLY' ? '지원하기' : '직접 의뢰하기'}
    </Button>
  );
}

// 공고에 지원할 때는 이미 제목이 있다. 직접 의뢰처럼 제목도 입력하는 경우에만 앞뒤 공백을 제거하고 길이를 검사한다.
const proposal = z.object({
  title: z
    .string()
    .trim()
    .min(2, '제목을 두 글자 이상 입력해 주세요.')
    .max(100, '제목은 100자까지 입력할 수 있어요.')
    .optional(),
  amount: z.number().int().min(100).max(1_000_000_000),
  duration: z.number().int().min(1).max(3650),
  scope: z
    .string()
    .trim()
    .min(2, '작업 범위를 두 글자 이상 입력해 주세요.')
    .max(2000, '작업 범위는 2,000자까지 입력할 수 있어요.'),
});
type Fields = z.infer<typeof proposal>;

/** 지원과 직접 의뢰에 맞는 금액·기간·작업 범위를 미리 채우고 직접 의뢰에서는 제목도 입력받는다. 생성에 성공하면 새 계약을 연다. */
function Proposal({ target, userId, close }: { target: Target; userId: string; close: () => void }) {
  const router = useRouter();
  const cache = useQueryClient();
  const { kind, targetId, title } = target;
  const direct = kind === 'DIRECT';
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Fields>({
    resolver: zodResolver(proposal),
    defaultValues: {
      ...(direct && { title: title.slice(0, 100) }),
      amount: target.amount,
      duration: target.duration,
      scope: direct
        ? '작업 계획과 최종 결과물을 전달해 주세요.'
        : title + ' 작업을 진행하고 결과물을 전달합니다.',
    },
  });
  const start = useMutation({
    // 공고 지원과 직접 의뢰를 구분할 종류와 대상 ID에 사용자가 채운 제안 조건을 더해 보낸다.
    mutationFn: (input: Fields) => practicePost('/practice', { kind, targetId, ...input }),
    // 방금 만든 거래가 내 계약에 보이도록 목록을 갱신하고 해당 거래로 이동한다.
    onSuccess: (trade) => {
      void cache.invalidateQueries({ queryKey: practiceKey(userId) });
      // 지원 직후 추천 화면으로 돌아가도 방금 지원한 공고가 남지 않도록 내 추천 목록을 다시 조회한다.
      if (kind === 'APPLY') void cache.invalidateQueries({ queryKey: ['recommendations', userId] });
      router.push(practicePath(trade.id));
    },
  });
  // 요청에 성공한 뒤 계약 화면이 열리기 전까지도 제출 버튼을 막아 같은 제안이 다시 전송되지 않게 한다.
  const busy = start.isPending || start.isSuccess;
  const submitLabel = direct ? '의뢰 보내기' : '지원서 제출';
  return (
    <form
      noValidate
      className="max-w-lg space-y-4"
      onSubmit={handleSubmit((input) => start.mutate(input))}
    >
      <h2 className="text-lg font-bold">{direct ? '의뢰 작성' : '지원서 작성'}</h2>
      {direct && (
        <FormField label="의뢰 제목" error={errors.title?.message}>
          <input className="field" maxLength={100} {...register('title')} />
        </FormField>
      )}
      <FormField
        label="제안 금액 (원)"
        error={errors.amount && '100원부터 10억 원까지 정수로 입력해 주세요.'}
      >
        <input type="number" className="field" {...register('amount', { valueAsNumber: true })} />
      </FormField>
      <FormField
        label="작업 기간 (일)"
        error={errors.duration && '1일부터 3,650일까지 정수로 입력해 주세요.'}
      >
        <input type="number" className="field" {...register('duration', { valueAsNumber: true })} />
      </FormField>
      <FormField label="작업 범위" error={errors.scope?.message}>
        <textarea rows={4} maxLength={2000} className="field" {...register('scope')} />
      </FormField>
      {start.error && (
        <p className="form-error" role="alert">
          {start.error.message}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="grow px-3" disabled={busy}>
          {busy ? '계약 확인 중…' : submitLabel}
        </Button>
        <Button type="button" variant="outline" className="px-3" disabled={busy} onClick={close}>
          취소
        </Button>
      </div>
    </form>
  );
}
