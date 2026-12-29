'use client';

/*
 * features/contracts/components 폴더는 계약 단계와 참여자에 맞는 협상·서명·납품 화면을 구성한다.
 * 이 파일은 최신 제안을 검토하고 새 조건을 작성하는 화면과 이전 협상 기록을 제공한다.
 */

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/utils/currency';
import { projectDescription } from '@/utils/demo';

import { minContractAmount, type OfferFields, offerSchema } from '../contract.schema';
import { type Contract, formatDate } from '../contract.types';
import { useContractAction } from '../hooks/useContracts';
import { EndNegotiation } from './EndNegotiation';

type Props = { contract: Contract; userId: string };

/** 최신 제안으로 폼을 채운다. 첫 제안은 지원서의 금액·기간과 공고 설명을 사용하고 현재 계약 버전을 붙여 보낸다. */
export function OfferForm({ contract }: { contract: Contract }) {
  const offer = contract.offers[0];
  const mutation = useContractAction('새 제안을 보냈어요.');
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<OfferFields>({
    resolver: zodResolver(offerSchema),
    defaultValues: {
      amount: offer?.amount ?? contract.application.amount,
      duration: offer?.duration ?? contract.application.duration,
      scope:
        offer?.scope ??
        projectDescription(contract.projectId, contract.project.description).slice(0, 4000),
    },
  });
  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={handleSubmit((fields) =>
        mutation.mutate({
          path: '/contracts/' + contract.id + '/offers',
          // 두 사람이 같은 조건을 열어 두고 각각 수정할 수 있다. 작성할 때 본 버전을 보내면 서버가 오래된 제안을 구분한다.
          body: { ...fields, version: contract.version },
        }),
      )}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          계약 금액 (원)
          <input
            type="number"
            min={minContractAmount}
            className="field mt-2"
            {...register('amount', { valueAsNumber: true })}
          />
          {errors.amount && (
            <small role="alert" className="text-red-700">
              계약 금액은 100원 이상 10억 원 이하의 정수로 입력해 주세요.
            </small>
          )}
        </label>
        <label>
          작업 기간 (일)
          <input
            type="number"
            className="field mt-2"
            {...register('duration', { valueAsNumber: true })}
          />
          {errors.duration && (
            <small role="alert" className="text-red-700">
              1~3650일 범위로 입력해 주세요.
            </small>
          )}
        </label>
      </div>
      <label className="block">
        작업 범위
        <textarea className="field mt-2 min-h-32" maxLength={4000} {...register('scope')} />
        {errors.scope && (
          <small role="alert" className="text-red-700">
            작업 범위를 2자 이상 입력해 주세요.
          </small>
        )}
      </label>
      {contract.status === 'SIGNING' && (
        <p className="text-sm text-amber-800">조건을 바꾸면 양측이 새 문안에 다시 서명해야 합니다.</p>
      )}
      <Button disabled={mutation.isPending}>{mutation.isPending ? '보내는 중…' : '제안 보내기'}</Button>
    </form>
  );
}

/** 최신 제안의 작성자와 결정 상태를 구분해 보여 준다. 이전 제안은 펼쳐서 비교할 수 있도록 별도로 모은다. */
export function Offers({ contract, userId }: Props) {
  const [editing, setEditing] = useState(false);
  const latest = contract.offers[0];
  const accept = useContractAction('양측이 확인할 계약서를 만들었어요.');
  const reject = useContractAction('제안을 거절했어요. 다른 조건으로 다시 제안할 수 있습니다.');
  const belowMinimum = latest && latest.amount < minContractAmount;
  // 협상 중인 상대의 최신 제안 중 거절 이력이 없고 결제 최소액을 충족한 경우에만 수락·거절 버튼을 함께 연다.
  const canAccept =
    latest &&
    !latest.rejectedAt &&
    !belowMinimum &&
    latest.authorId !== userId &&
    contract.status === 'NEGOTIATING';
  const isOwn = latest?.authorId === userId;
  return (
    <section id="offers" className="panel space-y-5 p-6 text-sm print:hidden">
      <h2 className="text-lg font-bold">계약 조건 협의</h2>
      {!latest && (
        <p className="text-slate-600">
          지원서에 적은 금액과 기간을 불러왔습니다. 두 분 중 한 분이 먼저 조건을 제안해 주세요.
        </p>
      )}
      {latest && (
        <div className="space-y-3">
          <div className="rounded-xl bg-slate-50 p-4">
            <p className="text-xs text-slate-600">
              {isOwn ? '내가 보낸 제안' : '상대방의 제안'} · {formatDate(latest.createdAt)}
            </p>
            <p className="my-2 text-lg font-bold">
              {formatCurrency(latest.amount)} · {latest.duration}일
            </p>
            <p className="break-words whitespace-pre-wrap text-slate-700">{latest.scope}</p>
          </div>
          {belowMinimum && (
            <p className="text-amber-800">
              카드 결제를 위해 계약 금액을 100원 이상으로 다시 제안해 주세요.
            </p>
          )}
          {latest.rejectedAt && (
            <p className="text-amber-800">거절된 제안입니다. 조건을 바꿔 다시 제안해 보세요.</p>
          )}
          {!latest.rejectedAt && !belowMinimum && isOwn && contract.status === 'NEGOTIATING' && (
            <p className="text-slate-600">상대방의 수락을 기다리고 있어요.</p>
          )}
          <div className="flex flex-wrap gap-2">
            {canAccept && (
              <Button
                disabled={accept.isPending || reject.isPending}
                onClick={() => accept.mutate({ path: '/offers/' + latest.id + '/accept' })}
              >
                제안 수락
              </Button>
            )}
            {canAccept && (
              <Button
                variant="outline"
                disabled={reject.isPending || accept.isPending}
                onClick={() => reject.mutate({ path: '/offers/' + latest.id + '/reject' })}
              >
                제안 거절
              </Button>
            )}
            <Button variant="outline" onClick={() => setEditing(!editing)}>
              {editing ? '취소' : '조건 변경 제안'}
            </Button>
          </div>
        </div>
      )}
      {(!latest || editing) && <OfferForm contract={contract} />}
      {contract.offers.length > 1 && (
        <details>
          <summary className="cursor-pointer font-semibold text-slate-600">
            이전 제안 {contract.offers.length - 1}건
          </summary>
          {contract.offers.slice(1).map((offer) => (
            <div key={offer.id} className="mt-3 border-t border-slate-200 pt-3">
              <p>
                {offer.authorId === userId ? '나' : '상대방'} · {formatCurrency(offer.amount)} ·{' '}
                {offer.duration}일
              </p>
              <p className="mt-1 break-words text-slate-600">{offer.scope}</p>
            </div>
          ))}
        </details>
      )}
      <EndNegotiation
        projectId={contract.projectId}
        contractId={contract.id}
        version={contract.version}
        isClient={userId === contract.client.id}
      />
    </section>
  );
}
