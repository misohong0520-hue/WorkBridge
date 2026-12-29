'use client';

/*
 * features/payments/components 폴더는 의뢰인의 결제 시작과 결제창 복귀, 승인 상태 확인 화면을 구성한다.
 * 이 파일은 토스에서 돌아온 주소를 읽고 서버가 확인한 주문 결과를 표시한다.
 */

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';

import { Button } from '@/components/ui/button';

import { confirmPayment } from '../payment.api';
import { PaymentResult } from './PaymentResult';

/** 주문 번호, 결제 키와 양의 정수 금액이 있으면 서버 승인을 요청한다. 정보가 빠진 경우와 승인 응답을 받지 못한 경우를 나눠 안내한다. */
export function PaymentCallback() {
  const params = useSearchParams();
  const requested = useRef(false);
  const cache = useQueryClient();
  const {
    mutate,
    data: order,
    error,
  } = useMutation({
    mutationFn: confirmPayment,
    // 서버가 확인한 주문 상태가 계약 목록과 상세에 반영되도록 이전 조회 결과를 갱신한다.
    onSuccess: () => cache.invalidateQueries({ queryKey: ['contracts'] }),
  });
  const orderId = params.get('orderId');
  const paymentKey = params.get('paymentKey');
  const amount = Number(params.get('amount'));
  // 브라우저 주소의 금액이 양의 정수인지 먼저 걸러 낸다. 실제 주문 금액과 일치하는지는 승인 요청을 받은 서버가 판단한다.
  const valid = Boolean(orderId && paymentKey?.trim() && Number.isSafeInteger(amount) && amount > 0);
  // 같은 화면에서 효과가 다시 실행돼도 승인 요청을 반복하지 않도록 전송 전에 요청 여부를 기록한다.
  useEffect(() => {
    if (requested.current || !valid || !orderId || !paymentKey) return;
    requested.current = true;
    mutate({ orderId, paymentKey, amount });
  }, [amount, mutate, orderId, paymentKey, valid]);
  if (order) return <PaymentResult order={order} />;
  if (valid && !error) return <p role="status">서버에서 결제 결과를 확인하고 있습니다…</p>;
  return (
    <div className="space-y-5">
      <p role="alert">
        {error
          ? '승인 결과를 확인할 수 없습니다. 내 계약에서 주문 상태를 확인해 주세요.'
          : '결제 확인에 필요한 정보가 누락되었습니다.'}
      </p>
      <Button asChild>
        <Link href="/contracts">내 계약에서 상태 확인</Link>
      </Button>
    </div>
  );
}
