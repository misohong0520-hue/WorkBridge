'use client';

/*
 * features/contracts/components 폴더는 계약 단계와 참여자에 맞는 협상·서명·납품 화면을 구성한다.
 * 이 파일은 결제 상태에 맞춰 납품과 검수를 열고, 제출 이력과 정산 내역을 보여 준다.
 */

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/utils/currency';

import { type DeliveryFields, deliverySchema } from '../contract.schema';
import { type Contract, formatDate } from '../contract.types';
import { useContractAction } from '../hooks/useContracts';
import { DeliveryReview } from './DeliveryReview';
import { WorkProgress } from './WorkProgress';

/** 검수 안내와 선택한 링크를 제출한다. 재납품이라면 어떤 제출본을 고쳤는지 이전 버전도 함께 보낸다. */
function DeliveryForm({ id, previousVersion }: { id: string; previousVersion?: number }) {
  const submit = useContractAction('결과물을 제출했어요.');
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<DeliveryFields>({ resolver: zodResolver(deliverySchema) });
  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={handleSubmit(({ message, url }) =>
        submit.mutate({
          path: '/contracts/' + id + '/deliveries',
          // 주소를 비워 두면 JSON에서 url이 빠진다. 첫 납품 때는 비교할 이전 버전도 없다.
          body: { message, url: url || undefined, previousVersion },
        }),
      )}
    >
      <label className="block">
        결과물 및 검수 안내
        <textarea
          className="field mt-2 min-h-28"
          placeholder={
            previousVersion
              ? '수정한 내용과 확인 방법을 적어 주세요.'
              : '작업 결과와 확인 방법을 적어 주세요.'
          }
          {...register('message')}
          maxLength={3000}
        />
      </label>
      {errors.message && (
        <p role="alert" className="text-red-700">
          검수 안내를 2자 이상 작성해 주세요.
        </p>
      )}
      <label className="block">
        결과물 링크 (선택)
        <input
          className="field mt-2"
          type="url"
          placeholder="https://"
          maxLength={1500}
          {...register('url')}
        />
      </label>
      {errors.url && (
        <p role="alert" className="text-red-700">
          HTTPS 주소를 입력해 주세요.
        </p>
      )}
      <p className="text-slate-600">외부 링크는 의뢰인이 열 수 있도록 공유 권한을 확인하세요.</p>
      <Button disabled={submit.isPending}>{previousVersion ? '수정본 제출' : '결과물 제출'}</Button>
    </form>
  );
}

/** 한 버전의 제출 시각, 작업 안내와 링크를 표시하고 그 버전에 대한 수정 요청을 바로 아래에 붙인다. */
function DeliveryRecord({ delivery }: { delivery: Contract['deliveries'][number] }) {
  return (
    <article className="space-y-3 rounded-xl bg-slate-50 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-bold">{delivery.version}차 제출본</h3>
        <time dateTime={delivery.createdAt} className="text-xs text-slate-600">
          {formatDate(delivery.createdAt)} 제출
        </time>
      </div>
      <p className="break-words whitespace-pre-wrap">{delivery.message}</p>
      {delivery.url && (
        <a
          className="block text-blue-700 underline"
          target="_blank"
          rel="noreferrer"
          href={delivery.url}
        >
          결과물 열기 ↗
        </a>
      )}
      {delivery.revision && (
        <div className="space-y-1 rounded-lg bg-amber-50 p-3 text-amber-950">
          <p className="font-semibold">의뢰인의 수정 요청</p>
          <time className="text-xs" dateTime={delivery.revision.createdAt}>
            {formatDate(delivery.revision.createdAt)}
          </time>
          <p className="break-words whitespace-pre-wrap">{delivery.revision.reason}</p>
        </div>
      )}
    </article>
  );
}

/** 서버에 기록된 총액, 적용 수수료와 순지급액을 표시한다. 기존 수수료율이 0인 거래는 전액 정산이라는 안내를 덧붙인다. */
function Settlement({ settlement }: { settlement: NonNullable<Contract['settlement']> }) {
  return (
    <div className="space-y-2 rounded-xl bg-emerald-50 p-4 text-emerald-950">
      <h3 className="font-bold">정산 완료</h3>
      <p>{formatDate(settlement.createdAt)}</p>
      <p>
        총액 {formatCurrency(settlement.amount)} · 수수료 {settlement.feeRate}% (
        {formatCurrency(settlement.feeAmount)})
      </p>
      <p className="text-lg font-bold">순지급액 {formatCurrency(settlement.netAmount)}</p>
      {settlement.feeRate === 0 && <p>기존 전액 정산 조건이 적용됐습니다.</p>}
    </div>
  );
}

/** 최신 납품과 이전 기록을 나눈다. 프리랜서는 작업·수정 중에 진행률과 결과물을 제출하고, 의뢰인은 검수 대기 중인 최신본을 검토한다. */
export function Delivery({ contract, isClient }: { contract: Contract; isClient: boolean }) {
  const [latest, ...previous] = contract.deliveries;
  const payment = contract.payments[0];
  // 서버가 대금 확인을 보류하는 동안은 새 작업을 막고 이전 진행 기록과 제출본은 계속 보여 준다.
  const held = payment?.status === 'HELD' && !payment.needsCheck && payment.amount === contract.amount;
  const working = contract.status === 'ACTIVE' || contract.status === 'REVISION_REQUESTED';
  const canSubmit = working && !isClient && held;
  const canReview = contract.status === 'DELIVERED' && isClient && held && !latest?.revision;
  return (
    <>
      <WorkProgress contract={contract} canRecord={canSubmit} />
      <section className="panel space-y-4 p-6 text-sm print:hidden">
        <h2 className="text-lg font-bold">결과물 및 검수</h2>
        {payment?.status === 'HELD' && payment.needsCheck && (
          <p role="status" className="rounded-xl bg-amber-50 p-4 text-amber-950">
            결제사 확인이 끝날 때까지 진행 기록, 결과물 제출 및 검수가 중단됩니다.
          </p>
        )}
        {payment?.status === 'REFUND_PENDING' && (
          <p role="status" className="rounded-xl bg-amber-50 p-4 text-amber-950">
            환불 처리 중에는 진행 기록, 결과물 제출 및 검수를 할 수 없습니다.
          </p>
        )}
        {contract.status === 'REFUNDED' && <p>환불이 완료되어 거래가 종료됐습니다.</p>}
        {latest && <DeliveryRecord delivery={latest} />}
        {!!previous.length && (
          <details className="space-y-3">
            <summary className="cursor-pointer text-slate-700">이전 제출본 {previous.length}건</summary>
            {previous.map((delivery) => (
              <DeliveryRecord key={delivery.id} delivery={delivery} />
            ))}
          </details>
        )}
        {working && held && isClient && <p>프리랜서가 작업 중입니다. 결과물이 도착하면 알려드릴게요.</p>}
        {canSubmit && (
          <DeliveryForm
            key={latest?.id ?? contract.id}
            id={contract.id}
            previousVersion={latest?.version}
          />
        )}
        {canReview && latest && <DeliveryReview key={latest.id} contract={contract} delivery={latest} />}
        {contract.settlement && <Settlement settlement={contract.settlement} />}
      </section>
    </>
  );
}
