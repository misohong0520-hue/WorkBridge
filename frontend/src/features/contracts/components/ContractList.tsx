'use client';

/*
 * features/contracts/components 폴더는 계약 단계와 참여자에 맞는 협상·서명·납품 화면을 구성한다.
 * 참여한 계약별로 프로젝트와 상대방, 금액을 표시하고 문안이 있는 거래에만 계약서 버튼을 제공한다.
 */

import { ArrowUpRight, FileText } from 'lucide-react';
import Link from 'next/link';

import { EmptyState } from '@/components/common/EmptyState';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { Button } from '@/components/ui/button';
import { PracticeList } from '@/features/practice-trades/PracticeList';
import { formatCurrency } from '@/utils/currency';

import { statusName } from '../contract.types';
import { useContracts } from '../hooks/useContracts';
import { ContractActions } from './ContractActions';

/** 세션과 계약 조회 오류를 나누어 재시도를 제공한다. 개인 거래 기록과 실제 계약이 모두 비었을 때 쓸 안내도 준비한다. */
export function ContractList() {
  const { me, contracts } = useContracts();
  if (me.error) return <ErrorMessage message={me.error.message} onRetry={me.refetch} />;
  if (me.data === null)
    return (
      <Button asChild>
        <Link href="/sign-in?next=/contracts">로그인하고 계약 확인</Link>
      </Button>
    );
  if (contracts.isPending) return <LoadingSkeleton />;
  if (contracts.error)
    return <ErrorMessage message={contracts.error.message} onRetry={contracts.refetch} />;
  const history = (
    <PracticeList
      userId={me.data?.id ?? ''}
      view="CONTRACT"
      empty={
        !contracts.data.length && (
          <EmptyState
            title="아직 계약이 없습니다"
            description="지원자를 선정하면 이곳에서 계약을 진행할 수 있어요."
            action={
              <Button asChild>
                <Link href="/projects">프로젝트 둘러보기</Link>
              </Button>
            }
          />
        )
      }
    />
  );
  return (
    <>
      {history}
      <ul className="space-y-4">
        {contracts.data.map((contract) => {
          // 한 계정으로 양쪽 역할을 맡을 수 있어 계약마다 내 ID를 대조해 상대방을 찾는다.
          const other = me.data?.id === contract.client.id ? contract.freelancer : contract.client;
          // 제안을 수락한 뒤에만 문안이 생긴다. 협상 결렬·프로젝트 취소로 종료된 거래에는 문안을 표시하지 않는다.
          const hasTerms = !['NEGOTIATING', 'ENDED', 'CANCELLED'].includes(contract.status);
          const href = '/contracts/' + encodeURIComponent(contract.id);
          const titleId = 'contract-title-' + contract.id;
          return (
            <li key={contract.id} className="panel transition hover:border-blue-400">
              <Link href={href} className="flex items-center gap-4 rounded-2xl p-5">
                <FileText className="hidden shrink-0 text-blue-600 sm:block" size={28} aria-hidden />
                <div className="min-w-0 flex-1">
                  <span className="text-xs font-bold text-blue-700">{statusName[contract.status]}</span>
                  <h2 id={titleId} className="my-1 truncate text-lg font-bold">
                    {contract.project.title}
                  </h2>
                  <p className="text-sm text-slate-600">
                    {other.name} · {contract.amount ? formatCurrency(contract.amount) : '금액 협의 중'}
                  </p>
                </div>
                <ArrowUpRight aria-hidden size={20} className="ml-auto shrink-0 text-slate-400" />
              </Link>
              {hasTerms && (
                <ContractActions
                  href={href}
                  source="contracts"
                  id={contract.id}
                  titleId={titleId}
                  signed={contract.status !== 'SIGNING'}
                />
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
