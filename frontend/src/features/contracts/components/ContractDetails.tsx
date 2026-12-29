'use client';

/*
 * features/contracts/components 폴더는 계약 단계와 참여자에 맞는 협상·서명·납품 화면을 구성한다.
 * 이 파일은 계약 상세의 진입점으로 현재 단계에 필요한 작업과 대화, 결제 요약을 한곳에 배치한다.
 */

import { ArrowLeft, Check } from 'lucide-react';
import Link from 'next/link';

import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { Button } from '@/components/ui/button';
import { ContractChat } from '@/features/chat/ContractChat';
import { ReviewPanel } from '@/features/contract-reviews/components/ReviewPanel';
import { PaymentStatusBadge } from '@/features/payments/components/PaymentStatusBadge';
import { useHealth } from '@/lib/useHealth';
import { formatCurrency } from '@/utils/currency';

import { type Contract, type ContractStatus, statusName } from '../contract.types';
import { useContract } from '../hooks/useContracts';
import { ContractDocument } from './ContractDocument';
import { Delivery } from './Delivery';
import { Offers } from './Offers';

/** 계약 전에는 지원서의 금액과 기간을 대신 보여 준다. 계약 단계와 최신 주문 상태에 따라 결제 또는 재확인을 안내한다. */
function ContractSummary({ contract, isClient }: { contract: Contract; isClient: boolean }) {
  const steps: ContractStatus[] = [
    'NEGOTIATING',
    'SIGNING',
    'SIGNED',
    'ACTIVE',
    'DELIVERED',
    'COMPLETED',
  ];
  // 종료된 거래는 종료 사유에 해당하는 단계만 남긴다. 수정 중이면 검수 대기 자리에 수정 요청을 표시한다.
  if (['CANCELLED', 'ENDED', 'REFUNDED'].includes(contract.status))
    steps.splice(0, steps.length, contract.status);
  if (String(contract.status) === 'REVISION_REQUESTED') steps.splice(4, 1, contract.status);
  const payment = contract.payments[0];
  const health = useHealth();
  // 승인 응답을 기다리는 중이거나 결과가 불명확하면 같은 주문의 상태를 확인하는 경로를 연다.
  const canCheckPayment = payment && ['UNKNOWN', 'CONFIRMING'].includes(payment.status);
  return (
    <aside className="panel space-y-5 self-start p-6 print:hidden">
      <div>
        <p className="text-sm text-slate-600">{contract.amount ? '계약 금액' : '지원 금액'}</p>
        <p className="mt-1 text-2xl font-bold">
          {formatCurrency(contract.amount ?? contract.application.amount)}
        </p>
        <p className="mt-1 text-sm text-slate-600">
          작업 기간 {contract.duration ?? contract.application.duration}일
        </p>
      </div>
      <ol className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-1">
        {steps.map((status, index) => {
          const active = contract.status === status;
          // 수정 요청이나 거래 종료로 단계 목록이 달라질 수 있어 현재 목록에서 앞선 항목만 완료로 표시한다.
          const done = index < steps.indexOf(contract.status);
          return (
            <li
              key={status}
              aria-current={active ? 'step' : undefined}
              className="flex items-center gap-2 text-slate-500 aria-[current=step]:font-bold aria-[current=step]:text-blue-700"
            >
              <span className="grid size-6 place-items-center rounded-full bg-blue-50 text-xs text-blue-700">
                {done ? <Check size={14} aria-label="완료" /> : index + 1}
              </span>
              {statusName[status]}
            </li>
          );
        })}
      </ol>
      {payment && <PaymentStatusBadge status={payment.status} />}
      {contract.status === 'SIGNED' && isClient && !health.paymentEnabled && !canCheckPayment && (
        <Button disabled className="w-full">
          {health.isPending ? '결제 설정 확인 중…' : '결제 준비 중'}
        </Button>
      )}
      {contract.status === 'SIGNED' &&
        (!isClient || health.paymentEnabled || canCheckPayment) &&
        (isClient ? (
          <Button asChild className="w-full">
            <Link href={'/contracts/' + contract.id + '/payment'}>결제하기</Link>
          </Button>
        ) : (
          <p className="text-sm text-slate-600">의뢰인의 결제를 기다리고 있어요.</p>
        ))}
    </aside>
  );
}

/**
 * 회원과 계약 조회 결과를 각각 확인하고 로그인 전에는 이 계약으로 돌아올 링크를 제공한다.
 * 현재 회원이 의뢰인인지 판별해 단계마다 가능한 작업을 보여 주고, 거래가 완료된 뒤에만 후기 영역을 연다.
 */
export function ContractDetails({ id }: { id: string }) {
  const { me, contract: query } = useContract(id);
  if (me.error) return <ErrorMessage message={me.error.message} onRetry={me.refetch} />;
  if (me.data === null)
    return (
      <Button asChild>
        <Link href={'/sign-in?next=/contracts/' + id}>로그인하고 계약 확인</Link>
      </Button>
    );
  if (query.error) return <ErrorMessage message={query.error.message} onRetry={query.refetch} />;
  if (!me.data || !query.data) return <LoadingSkeleton />;
  const contract = query.data;
  const userId = me.data.id;
  const isClient = userId === contract.client.id;
  return (
    <>
      <Link
        className="mb-6 inline-flex items-center gap-2 text-sm text-slate-600 print:hidden"
        href="/contracts"
      >
        <ArrowLeft size={16} aria-hidden />내 계약
      </Link>
      <h1 className="mb-2 text-2xl font-bold tracking-tight sm:text-3xl print:hidden">
        {contract.project.title}
      </h1>
      <p className="mb-7 text-sm text-slate-600 print:hidden">
        의뢰인 {contract.client.name} · 프리랜서 {contract.freelancer.name}
      </p>
      <div className="grid gap-5 lg:grid-cols-[1fr_260px] print:block">
        <div className="min-w-0 space-y-5">
          {contract.endedAt && (
            <div className="panel p-6 print:hidden">
              <h2 className="font-bold">{statusName[contract.status]}</h2>
              <p className="mt-2 break-words text-slate-600">{contract.endReason}</p>
            </div>
          )}
          {contract.terms && !contract.endedAt && (
            <ContractDocument key={contract.version} contract={contract} userId={userId} />
          )}
          {['NEGOTIATING', 'SIGNING'].includes(contract.status) && (
            <Offers key={contract.status + contract.version} contract={contract} userId={userId} />
          )}
          {['ACTIVE', 'DELIVERED', 'REVISION_REQUESTED', 'COMPLETED', 'REFUNDED'].includes(
            contract.status,
          ) && <Delivery contract={contract} isClient={isClient} />}
          {contract.status === 'COMPLETED' && <ReviewPanel contract={contract} userId={userId} />}
          <ContractChat key={contract.id + userId} contract={contract} userId={userId} />
        </div>
        <ContractSummary contract={contract} isClient={isClient} />
      </div>
    </>
  );
}
