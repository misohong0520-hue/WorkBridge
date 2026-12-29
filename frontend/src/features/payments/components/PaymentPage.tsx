'use client';

/*
 * features/payments/components 폴더는 의뢰인의 결제 시작과 결제창 복귀, 승인 상태 확인 화면을 구성한다.
 * 이 파일은 계약 당사자와 최근 주문을 확인해 결제 요청 또는 승인·정산·환불 결과를 보여 준다.
 */

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LockKeyhole } from 'lucide-react';
import Link from 'next/link';

import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { Button } from '@/components/ui/button';
import { formatMoney } from '@/features/contracts/contract.types';
import { useContract } from '@/features/contracts/hooks/useContracts';
import { useHealth } from '@/lib/useHealth';

import { createOrder, requestPayment } from '../payment.api';
import { PaymentResult } from './PaymentResult';

/** 해당 계약의 의뢰인에게만 결제 화면을 제공한다. 양측 서명이 끝나고 결제 기능을 사용할 수 있을 때 요청 버튼을 활성화한다. */
export function PaymentPage({ id }: { id: string }) {
  const { me, contract } = useContract(id);
  const cache = useQueryClient();
  const health = useHealth();
  const pay = useMutation({
    // 서버가 발급한 주문을 받아 결제창을 연다. 화면에서 금액을 새로 계산하지 않는다.
    mutationFn: async (title: string) => requestPayment(await createOrder(id), title, health.clientKey),
    // 창이 닫힌 경우에도 주문이 이미 생성됐을 수 있어 계약 상태를 다시 확인한다.
    onSettled: () => cache.invalidateQueries({ queryKey: ['contracts'] }),
  });
  // 회원 조회에 실패하면 계약 조회도 시작할 수 없다. 실패한 단계부터 다시 요청한다.
  if (me.error) return <ErrorMessage message="회원 정보를 확인할 수 없습니다." onRetry={me.refetch} />;
  if (me.data === null)
    return (
      <Button asChild>
        <Link href="/sign-in">로그인하기</Link>
      </Button>
    );
  if (contract.error) return <ErrorMessage message="계약 정보가 없습니다." onRetry={contract.refetch} />;
  if (!contract.data || !me.data) return <LoadingSkeleton />;
  const current = contract.data;
  if (current.client.id !== me.data.id) return <ErrorMessage message="의뢰인만 결제할 수 있습니다." />;
  const recent = current.payments[0];
  // 결제 직후의 응답보다 계약에서 다시 읽은 주문이 우선이다. 환불 중이거나 환불된 주문도 결과만 표시한다.
  const order = recent ? { ...recent, contractId: id } : pay.data;
  const showResult = order && !['READY', 'FAILED', 'EXPIRED'].includes(order.status);
  const title = current.project.title;
  const requestLabel = pay.error ? '결제 다시 시도' : '결제 요청';
  return (
    <section className="panel space-y-6 p-7">
      <h1 className="flex items-center gap-2 text-2xl font-bold">
        <LockKeyhole className="text-blue-600" aria-hidden />
        결제
      </h1>
      <h2 className="text-lg font-semibold">{title}</h2>
      {showResult ? (
        <PaymentResult key={order.orderId} order={order} needsCheck={recent?.needsCheck} />
      ) : (
        <div className="space-y-5">
          <p className="text-3xl font-bold">{formatMoney(current.amount ?? 0)}</p>
          {health.paymentEnabled && (
            <p className="text-sm font-semibold text-blue-700">
              {health.clientKey ? '토스페이먼츠 · 카드' : '바로 결제'}
            </p>
          )}
          <p className="text-sm leading-6 text-slate-600">
            검수를 승인하면 계약 조건에 따라 정산합니다.
          </p>
          <Button
            className="w-full"
            disabled={!health.paymentEnabled || pay.isPending || current.status !== 'SIGNED'}
            onClick={() => pay.mutate(title)}
          >
            {pay.isPending ? '결제 확인 중…' : requestLabel}
          </Button>
          {!health.isPending && !health.paymentEnabled && (
            <p className="text-sm text-slate-600" role="status">
              결제 준비 중입니다. 계약은 그대로 보관됩니다.
            </p>
          )}
          {current.status !== 'SIGNED' && <p className="text-sm">양측 서명 후 결제할 수 있습니다.</p>}
          {pay.error && (
            <p role="alert" className="text-sm text-red-700">
              {pay.error.message}
            </p>
          )}
          <Link className="block text-center text-sm text-blue-700" href={'/contracts/' + id}>
            계약서로 돌아가기
          </Link>
        </div>
      )}
    </section>
  );
}
