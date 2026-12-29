'use client';

/*
 * features/contracts/components 폴더는 계약 단계와 참여자에 맞는 협상·서명·납품 화면을 구성한다.
 * 이 파일은 현재 선정만 끝내는 협상 종료와 공고 전체를 취소하는 작업을 분리한다.
 */

import { useState } from 'react';

import { Button } from '@/components/ui/button';

import { useContractAction } from '../hooks/useContracts';

type Props = { projectId: string; contractId?: string; version: number; isClient: boolean };

/** 계약이 있으면 협상 종료를, 의뢰인에게는 프로젝트 취소를 제공한다. 두 경우 모두 결과를 안내한 뒤 사유를 받는다. */
export function EndNegotiation({ projectId, contractId, version, isClient }: Props) {
  const [mode, setMode] = useState<'cancel' | 'end'>();
  const [reason, setReason] = useState('');
  const cancel = mode === 'cancel';
  const action = useContractAction(cancel ? '프로젝트를 취소했어요.' : '협상을 종료했어요.');
  if (!mode)
    return (
      <div className="flex flex-wrap justify-center gap-1">
        {contractId && (
          <Button variant="ghost" size="sm" onClick={() => setMode('end')}>
            협상 종료
          </Button>
        )}
        {isClient && (
          <Button variant="ghost" size="sm" className="text-red-700" onClick={() => setMode('cancel')}>
            프로젝트 취소
          </Button>
        )}
      </div>
    );
  return (
    <form
      className="space-y-3 rounded-xl border border-red-200 bg-rose-50 p-4 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        // 취소는 공고에, 협상 종료는 계약에 요청한다. 화면에서 확인한 버전과 진행 중인 계약 정보를 함께 보낸다.
        action.mutate(
          {
            path: cancel
              ? '/projects/' + projectId + '/cancel'
              : '/contracts/' + contractId + '/end-negotiation',
            body: { reason: reason.trim(), version, ...(cancel && contractId && { contractId }) },
          },
          // 실패했을 때 입력한 사유를 다시 쓸 수 있도록 성공한 경우에만 입력 모드를 닫는다.
          { onSuccess: () => setMode(undefined) },
        );
      }}
    >
      <p className="font-semibold">{cancel ? '프로젝트를 취소할까요?' : '협상을 종료할까요?'}</p>
      <p>
        {cancel
          ? '공고와 진행 중인 선정을 취소합니다. 다시 모집할 수 없습니다.'
          : '현재 선정을 해제하고 기한이 남은 경우 새 지원자를 모집합니다.'}
      </p>
      <label className="block">
        {cancel ? '취소 사유' : '종료 사유'}
        <textarea
          className="field mt-1 min-h-20"
          value={reason}
          required
          minLength={2}
          maxLength={300}
          onChange={(e) => setReason(e.currentTarget.value)}
          placeholder="상대방에게 전달할 사유를 적어 주세요."
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={action.isPending || reason.trim().length < 2}
          className="bg-red-700 text-white hover:bg-red-800"
        >
          {cancel ? '공고 취소 확정' : '협상 종료 확정'}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={action.isPending}
          onClick={() => setMode(undefined)}
        >
          돌아가기
        </Button>
      </div>
    </form>
  );
}
