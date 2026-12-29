'use client';

/*
 * features/practice-trades 폴더는 예시 상대와 진행하는 거래를 회원별 개인 기록으로 관리한다.
 * 이 파일은 개인 거래의 카드 결제 복귀 정보를 확인하고 승인 뒤 해당 계약으로 돌려보낸다. 실패가 확정되면 재시도를 안내한다.
 */

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';

import { AccessGate } from '@/components/common/AccessGate';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';

import { practiceApi, practiceKey, practicePath, practicePost } from './practice';

/** 회원 정보를 확인하고 돌아온 거래 ID와 로그인한 회원 ID를 승인 화면에 넘긴다. */
export function PracticeCallback({ id }: { id: string }) {
  return <AccessGate>{(me) => <Confirm id={id} userId={me.id} />}</AccessGate>;
}

/** 서버가 결제 실패를 확인한 경우에만 다시 결제하도록 안내한다. 통신이 끊겼다면 승인 여부부터 확인해야 한다. */
function confirmationMessage(error: Error | null) {
  if (!error) return '결제 확인 정보가 누락되었습니다.';
  if (error instanceof ApiError && error.code === 'PAYMENT_DECLINED') return error.message;
  return '승인 결과를 확인하지 못했습니다. 계약 화면에서 현재 상태를 확인하세요.';
}

/** 주문 번호와 결제 키, 100원 이상의 정수 금액을 확인한다. 서버에서 승인 결과를 받으면 상세 캐시를 바꾸고 해당 계약 주소로 이동한다. */
function Confirm({ id, userId }: { id: string; userId: string }) {
  const params = useSearchParams();
  const paymentKey = params.get('paymentKey');
  const orderId = params.get('orderId');
  const amount = Number(params.get('amount'));
  const valid = Boolean(
    paymentKey?.trim() && orderId?.trim() && Number.isSafeInteger(amount) && amount >= 100,
  );
  // useRef는 같은 화면이 다시 그려져도 값을 기억한다. 페이지를 새로 열면 초기화되므로 중복 승인은 서버에서도 확인해야 한다.
  const sent = useRef(false);
  const router = useRouter();
  const cache = useQueryClient();
  const path = practicePath(id);
  const { mutate, isSuccess, error } = useMutation({
    // 복귀 주소에서 읽은 정보는 서버가 기존 주문과 대조해 승인하도록 전달한다.
    mutationFn: () => practicePost(practiceApi(id) + '/confirm', { paymentKey, orderId, amount }),
    // 확인 결과를 같은 회원의 해당 거래에만 즉시 반영한다.
    onSuccess: (trade) => cache.setQueryData([...practiceKey(userId), id], trade),
    // 승인 결과를 받지 못한 경우에도 서버의 최신 거래 상태를 다시 확인한다.
    onSettled: () => cache.invalidateQueries({ queryKey: practiceKey(userId) }),
  });
  // 이 화면에서 같은 복귀 정보로 승인 요청을 두 번 보내지 않도록 최초 전송을 기억한다.
  useEffect(() => {
    if (sent.current || !valid) return;
    sent.current = true;
    mutate();
  }, [valid, mutate]);
  useEffect(() => {
    // 뒤로 가기에서 결제 복귀 주소를 다시 열지 않도록 현재 기록을 거래 화면으로 교체한다.
    if (isSuccess) router.replace(path);
  }, [isSuccess, router, path]);
  if (valid && !error) return <p role="status">토스 결제 결과를 확인하고 있습니다…</p>;
  return (
    <>
      <p role="alert">{confirmationMessage(error)}</p>
      <Button asChild>
        <Link replace href={path}>
          계약서로 돌아가기
        </Link>
      </Button>
    </>
  );
}
