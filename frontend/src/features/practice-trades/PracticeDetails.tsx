'use client';

/*
 * features/practice-trades 폴더는 예시 상대와 진행하는 거래를 회원별 개인 기록으로 관리한다.
 * 이 파일은 내 개인 거래 한 건의 계약 조건, 진행 단계와 다음 작업, 결제 내역을 모아 보여 준다.
 */

import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Check } from 'lucide-react';
import Link from 'next/link';

import { AccessGate } from '@/components/common/AccessGate';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { ContractHeading } from '@/features/contracts/components/ContractActions';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { formatCurrency } from '@/utils/currency';

import {
  hasPracticeSignature,
  type Practice,
  practiceApi,
  practiceKey,
  practiceStatus,
} from './practice';
import { PracticeActions } from './PracticeActions';
import { PracticeReceipt } from './PracticeReceipt';

/** 내 계약 목록으로 돌아가는 링크를 제공한다. 계정이 바뀌면 이전 거래 화면의 입력 상태를 새로 시작한다. */
export function PracticeDetails({ id }: { id: string }) {
  return (
    <main className="mx-auto max-w-3xl space-y-5 px-5 py-8">
      <Link
        href="/contracts"
        className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-blue-700"
      >
        <ArrowLeft size={16} aria-hidden /> 내 계약
      </Link>
      <AccessGate>{(me) => <Trade key={me.id} userId={me.id} id={id} />}</AccessGate>
    </main>
  );
}

/** 회원과 거래 ID별로 상세를 조회하고 지원과 직접 의뢰에 따라 상대 역할을 표시한다. 후기까지 끝낸 거래에서는 작업 영역을 닫는다. */
function Trade({ userId, id }: { userId: string; id: string }) {
  const query = useQuery({
    queryKey: [...practiceKey(userId), id],
    // 경로에서 선택한 거래만 요청하고 다른 화면으로 이동할 때는 불필요한 요청을 취소한다.
    queryFn: ({ signal }) => api<Practice>(practiceApi(id), { signal }),
    staleTime: 0,
    retry: false,
  });
  if (query.error) return <ErrorMessage message={query.error.message} onRetry={() => query.refetch()} />;
  const trade = query.data;
  if (!trade) return <LoadingSkeleton />;
  return (
    <>
      <header>
        <span className="text-sm font-semibold text-blue-700">
          {trade.kind === 'APPLY' ? '프로젝트 지원' : '직접 의뢰'}
        </span>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{trade.title}</h1>
      </header>
      <Progress trade={trade} />
      <section className="panel space-y-4 p-5 sm:p-7">
        <ContractHeading source="practice" id={trade.id} signed={hasPracticeSignature(trade)}>
          <span
            role="status"
            className="rounded-lg bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-800"
          >
            {practiceStatus(trade)}
          </span>
        </ContractHeading>
        <p className="text-xl font-bold">
          {formatCurrency(trade.amount)} · {trade.duration}일
        </p>
        <p className="leading-7 whitespace-pre-wrap text-slate-700">{trade.scope}</p>
        {!hasPracticeSignature(trade) && (
          <p className="text-sm text-slate-600">서명을 마치면 계약서를 PDF로 내려받을 수 있습니다.</p>
        )}
        <div className="grid gap-2 border-t pt-4 text-sm sm:grid-cols-2">
          <div>
            <strong>
              {trade.kind === 'APPLY' ? '의뢰인' : '프리랜서'} · {trade.counterpart}
            </strong>
            <p className="mt-1 text-slate-600">조건 자동 수락 · 자동 서명</p>
          </div>
          <div>
            <strong>{trade.kind === 'APPLY' ? '프리랜서' : '의뢰인'} · 나</strong>
            <p className="mt-1 text-slate-600">
              {trade.signer ? trade.signer + ' 서명 완료' : '서명 대기'}
            </p>
          </div>
        </div>
      </section>
      <PracticeReceipt trade={trade} />
      {trade.status !== 'REVIEWED' && (
        <PracticeActions key={trade.version} trade={trade} userId={userId} />
      )}
    </>
  );
}

const phases = ['계약', '결제', '납품·검수', '정산', '후기'];

/** 서버 상태를 다섯 단계의 위치로 변환한다. 납품과 검수는 한 단계로 묶고 후기 작성을 마치면 모든 단계를 완료로 표시한다. */
function Progress({ trade }: { trade: Practice }) {
  // 단계 번호는 0부터 시작한다. 정산까지 끝난 COMPLETED에서는 후기(4)를 가리키고 REVIEWED는 마지막 인덱스를 넘어 모두 완료로 그린다.
  const current = { SIGNING: 0, SIGNED: 1, ACTIVE: 2, DELIVERED: 2, COMPLETED: 4, REVIEWED: 5 }[
    trade.status
  ];
  return (
    <ol
      aria-label="거래 진행 단계"
      className="grid grid-cols-5 gap-1 text-center text-xs font-semibold sm:text-sm"
    >
      {phases.map((phase, index) => (
        <li
          key={phase}
          aria-current={index === current ? 'step' : undefined}
          className={cn(
            'flex flex-col items-center gap-1 rounded-lg border bg-white py-2 text-slate-500 sm:flex-row sm:justify-center sm:gap-2',
            index < current && 'text-blue-700',
            index === current && 'border-blue-600 bg-blue-600 text-white',
          )}
        >
          {index < current ? (
            <>
              <Check size={16} aria-hidden />
              <span className="sr-only">완료</span>
            </>
          ) : (
            index + 1
          )}
          <span>{phase}</span>
        </li>
      ))}
    </ol>
  );
}
