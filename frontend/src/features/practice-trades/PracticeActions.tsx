'use client';

/*
 * features/practice-trades 폴더는 예시 상대와 진행하는 거래를 회원별 개인 기록으로 관리한다.
 * 이 파일은 거래 단계에 맞춰 서명, 결제, 납품, 검수와 후기 입력을 한 번에 하나씩 제공한다.
 */

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { ReviewForm } from '@/features/contract-reviews/components/ReviewForm';
import { signSchema } from '@/features/contracts/contract.schema';
import { ApiError } from '@/lib/api';

import { type Practice, type PracticeAction, practiceApi, practiceKey, practicePost } from './practice';
import { PracticePayment } from './PracticePayment';

type Controls = { busy: boolean; send: (action: PracticeAction) => void };

/** 현재 버전을 붙여 선택한 작업을 요청하고 진행 중에는 중복 제출을 막는다. 변경된 상세와 내 거래 목록을 함께 갱신한다. */
export function PracticeActions({ trade, userId }: { trade: Practice; userId: string }) {
  const cache = useQueryClient();
  const key = practiceKey(userId);
  const action = useMutation({
    // 사용자가 보고 있던 거래 버전을 함께 보내 다른 탭이 이미 처리한 동작인지 서버가 구별하게 한다.
    mutationFn: (input: PracticeAction) =>
      practicePost(practiceApi(trade.id) + '/actions', { ...input, version: trade.version }),
    // 응답으로 받은 거래를 상세 화면에 바로 반영하고, 목록은 별도로 다시 조회해 상태 문구를 맞춘다.
    onSuccess: (updated) => {
      cache.setQueryData([...key, trade.id], updated);
      // 상세 키는 목록 키 뒤에 거래 ID를 붙인 형태다. exact를 켜야 방금 저장한 상세 결과는 그대로 두고 목록만 갱신한다.
      void cache.invalidateQueries({ queryKey: key, exact: true });
    },
    // 버전이 충돌하면 다른 화면에서 먼저 진행했을 수 있으므로 목록과 상세를 모두 다시 읽는다.
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409)
        void cache.invalidateQueries({ queryKey: key });
    },
  });
  const controls: Controls = { busy: action.isPending, send: action.mutate };
  return (
    <section className="panel space-y-4 p-5 sm:p-7">
      {trade.status === 'SIGNING' && <Sign {...controls} />}
      {trade.status === 'SIGNED' && (
        <PracticePayment
          trade={trade}
          userId={userId}
          busy={controls.busy}
          pay={() => controls.send({ action: 'PAY' })}
        />
      )}
      {trade.status === 'ACTIVE' && <Deliver {...controls} />}
      {trade.status === 'DELIVERED' && (
        <>
          <h2 className="text-lg font-bold">납품 검수</h2>
          <p className="text-sm leading-6 text-slate-700">
            납품 내용을 확인하고 승인하면 수수료 10%를 제외한 금액을 정산합니다.
          </p>
          <Button disabled={controls.busy} onClick={() => controls.send({ action: 'APPROVE' })}>
            검수 승인하기
          </Button>
        </>
      )}
      {trade.status === 'COMPLETED' && (
        <>
          <h2 className="text-lg font-bold">거래 후기 작성</h2>
          <ReviewForm
            busy={controls.busy}
            submitLabel="후기 등록하기"
            onSubmit={({ rating, comment }) => controls.send({ action: 'REVIEW', rating, comment })}
          />
        </>
      )}
      {action.error && (
        <p className="form-error" role="alert">
          {action.error.message}
        </p>
      )}
    </section>
  );
}

/** 서명자 이름과 계약 동의를 검사한 뒤 통과한 값으로 서명 작업을 요청한다. */
function Sign({ busy, send }: Controls) {
  const {
    register,
    formState: { errors },
    handleSubmit,
  } = useForm({
    resolver: zodResolver(signSchema),
    defaultValues: { name: '', consent: false },
  });
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={handleSubmit(({ name }) => send({ action: 'SIGN', name, consent: true }))}
    >
      <h2 className="text-lg font-bold">계약 조건 확인</h2>
      <label className="label">
        서명자 이름
        <input
          className="field"
          maxLength={60}
          autoComplete="off"
          placeholder="이름을 입력하세요"
          {...register('name')}
        />
      </label>
      {errors.name && (
        <p className="form-error" role="alert">
          서명자 이름을 입력해 주세요.
        </p>
      )}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" {...register('consent')} />위 계약 조건을 읽고 전자서명에
        동의합니다.
      </label>
      {errors.consent && (
        <p className="form-error" role="alert">
          계약 내용에 동의해 주세요.
        </p>
      )}
      <Button disabled={busy}>계약서 서명</Button>
    </form>
  );
}

const deliverySchema = z.object({
  message: z.string().trim().min(2).max(2000),
});

/** 납품 내용의 양끝 공백을 제거하고 길이를 검사한다. 검수와 수수료 차감 안내를 보여 준 뒤 납품 작업을 요청한다. */
function Deliver({ busy, send }: Controls) {
  const {
    register,
    formState: { errors },
    handleSubmit,
  } = useForm({ resolver: zodResolver(deliverySchema) });
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={handleSubmit(({ message }) => send({ action: 'DELIVER', message }))}
    >
      <h2 className="text-lg font-bold">결과물 제출</h2>
      <p className="text-sm leading-6 text-slate-700">
        납품 후 검수가 끝나면 수수료 10%를 제외한 금액을 정산합니다.
      </p>
      <label className="label">
        납품 내용
        <textarea
          className="field"
          rows={4}
          maxLength={2000}
          placeholder="완료한 작업을 적어 주세요."
          {...register('message')}
        />
      </label>
      {errors.message && (
        <p className="form-error" role="alert">
          납품 내용을 두 글자 이상 입력해 주세요.
        </p>
      )}
      <Button disabled={busy}>납품하기</Button>
    </form>
  );
}
