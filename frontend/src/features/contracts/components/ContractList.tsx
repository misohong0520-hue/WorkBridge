'use client';

/*
 * features/contracts/components 폴더는 계약 단계와 참여자에 맞는 협상·서명·납품 화면을 구성한다.
 * 이 파일은 참여한 계약 목록에 프로젝트와 상대방, 금액을 표시하고 계약 상세로 연결한다.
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
          return (
            <li key={contract.id}>
              <Link
                href={'/contracts/' + contract.id}
                className="panel flex items-center gap-4 p-5 transition hover:border-blue-400"
              >
                <FileText className="hidden shrink-0 text-blue-600 sm:block" size={28} aria-hidden />
                <div className="min-w-0 flex-1">
                  <span className="text-xs font-bold text-blue-700">{statusName[contract.status]}</span>
                  <h2 className="my-1 truncate text-lg font-bold">{contract.project.title}</h2>
                  <p className="text-sm text-slate-600">
                    {other.name} · {contract.amount ? formatCurrency(contract.amount) : '금액 협의 중'}
                  </p>
                </div>
                <ArrowUpRight aria-hidden size={20} className="text-slate-400" />
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
