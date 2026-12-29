'use client';

/*
 * features/contracts/components 폴더는 계약 단계와 참여자에 맞는 협상·서명·납품 화면을 구성한다.
 * 이 파일은 의뢰인이 납품본을 확인하고 수정을 요청하거나 정산을 승인하도록 돕는다.
 */

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Button } from '@/components/ui/button';

import type { Contract } from '../contract.types';
import { useContractAction } from '../hooks/useContracts';

const revisionSchema = z.object({
  reason: z.string().trim().min(2).max(1000),
});

/** 수정할 내용을 입력받아 해당 납품 ID에 연결한다. 취소하면 사유를 전송하지 않고 검수 선택 화면으로 돌아간다. */
function RevisionForm({ deliveryId, onCancel }: { deliveryId: string; onCancel: () => void }) {
  const request = useContractAction('수정 요청을 전달했어요.');
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof revisionSchema>>({ resolver: zodResolver(revisionSchema) });
  return (
    <form
      className="space-y-3"
      noValidate
      onSubmit={handleSubmit((body) =>
        request.mutate({ path: '/deliveries/' + deliveryId + '/revisions', body }),
      )}
    >
      <label className="block">
        수정 요청 사유
        <textarea
          className="field mt-2 min-h-24"
          placeholder="수정할 부분과 원하는 결과를 설명해 주세요."
          maxLength={1000}
          readOnly={request.isPending}
          aria-invalid={!!errors.reason}
          {...register('reason')}
        />
      </label>
      {errors.reason && (
        <p role="alert" className="text-red-700">
          사유를 2자 이상 입력해 주세요.
        </p>
      )}
      <p className="text-slate-600">요청을 보내면 새 결과물이 도착한 뒤 검수할 수 있어요.</p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={request.isPending}>
          {request.isPending ? '보내는 중…' : '수정 요청 보내기'}
        </Button>
        <Button type="button" variant="outline" disabled={request.isPending} onClick={onCancel}>
          취소
        </Button>
      </div>
    </form>
  );
}

/** 수정을 선택하면 사유 입력창을 연다. 승인할 때는 계약에 기록된 수수료 조건을 먼저 안내하고 검토한 납품 버전을 보낸다. */
export function DeliveryReview({
  contract,
  delivery,
}: {
  contract: Contract;
  delivery: Contract['deliveries'][number];
}) {
  const [mode, setMode] = useState<'approve' | 'revise'>();
  const complete = useContractAction('검수와 정산을 완료했어요.');
  if (mode === 'revise')
    return <RevisionForm deliveryId={delivery.id} onCancel={() => setMode(undefined)} />;

  // 예전 계약에는 수수료가 없을 수 있으므로 검수 확인 문구를 이 계약의 적용률에 맞춘다.
  const policy =
    contract.feeRate === 0
      ? '기존 계약 조건에 따라 전액을 정산합니다.'
      : '계약 금액에서 수수료 ' + contract.feeRate + '%를 차감해 정산합니다.';
  return (
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => setMode('approve')}>검수 완료</Button>
      <Button variant="outline" onClick={() => setMode('revise')}>
        수정 요청
      </Button>
      <ConfirmDialog
        open={mode === 'approve'}
        title="검수를 완료할까요?"
        description={delivery.version + '차 제출본을 승인하면 ' + policy}
        confirmLabel="승인 및 정산"
        pending={complete.isPending}
        onCancel={() => setMode(undefined)}
        onConfirm={() =>
          // 검수 중에 새 납품본이 생겨도 내가 검토한 버전과 다르면 서버가 승인을 거절할 수 있도록 한다.
          complete.mutate(
            { path: '/contracts/' + contract.id + '/complete', body: { version: delivery.version } },
            // 성공과 실패 모두 결과를 받은 뒤 확인 창을 닫아 같은 요청을 바로 다시 보내지 않게 한다.
            { onSettled: () => setMode(undefined) },
          )
        }
      />
    </div>
  );
}
