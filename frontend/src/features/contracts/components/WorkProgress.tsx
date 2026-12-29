'use client';

/*
 * features/contracts/components 폴더는 계약 단계와 참여자에 맞는 협상·서명·납품 화면을 구성한다.
 * 이 파일은 작업 완료율과 메모를 납품·검수 절차와 별도로 기록하고 보여 준다.
 */

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Button } from '@/components/ui/button';

import { type Contract, formatDate } from '../contract.types';
import { useContractAction } from '../hooks/useContracts';

const progressSchema = z.object({
  percent: z.number().int().min(0).max(100),
  note: z.string().trim().min(1).max(500),
});

/** 0~100 범위의 정수와 메모를 저장하고 성공한 뒤에만 입력을 비운다. 100을 입력해도 결과물 제출은 별도 절차다. */
function ProgressForm({ id }: { id: string }) {
  const record = useContractAction('진행 상황을 공유했어요.');
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<z.infer<typeof progressSchema>>({ resolver: zodResolver(progressSchema) });

  return (
    <form
      className="space-y-3"
      noValidate
      onSubmit={handleSubmit((body) =>
        // 저장됐을 때만 입력을 비운다. 요청에 실패하면 작성 중인 메모를 그대로 수정할 수 있다.
        record.mutate({ path: '/contracts/' + id + '/progress', body }, { onSuccess: () => reset() }),
      )}
    >
      <div className="grid items-start gap-3 sm:grid-cols-[8rem_1fr]">
        <label>
          진행률 (%)
          <input
            className="field mt-1"
            type="number"
            min={0}
            max={100}
            step={1}
            inputMode="numeric"
            readOnly={record.isPending}
            aria-invalid={!!errors.percent}
            {...register('percent', { valueAsNumber: true })}
          />
        </label>
        <label>
          진행 메모
          <textarea
            className="field mt-1 min-h-16"
            rows={2}
            placeholder="완료한 작업과 다음 계획을 알려 주세요."
            maxLength={500}
            readOnly={record.isPending}
            aria-invalid={!!errors.note}
            {...register('note')}
          />
        </label>
      </div>
      {errors.percent && (
        <p role="alert" className="text-red-700">
          진행률은 0부터 100까지 정수로 입력해 주세요.
        </p>
      )}
      {errors.note && (
        <p role="alert" className="text-red-700">
          진행 메모를 입력해 주세요.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" disabled={record.isPending}>
          {record.isPending ? '저장 중…' : '진행률 기록'}
        </Button>
        <p className="text-slate-600">100%를 기록해도 결과물 제출과 검수 승인이 필요해요.</p>
      </div>
    </form>
  );
}

/** 한 번 기록한 진행률과 메모를 작성 시각과 함께 표시한다. */
function ProgressRecord({ entry }: { entry: Contract['progress'][number] }) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <strong className="text-blue-700">{entry.percent}%</strong>
        <time dateTime={entry.createdAt} className="text-xs text-slate-600">
          {formatDate(entry.createdAt)}
        </time>
      </div>
      <p className="break-words whitespace-pre-wrap">{entry.note}</p>
    </div>
  );
}

/** 최신 진행률과 이전 기록을 구분하고 기록 권한이 있을 때만 입력 폼을 제공한다. 기록 없이 완료되거나 환불된 계약에서는 영역을 숨긴다. */
export function WorkProgress({ contract, canRecord }: { contract: Contract; canRecord: boolean }) {
  const [latest, ...previous] = contract.progress;
  if (!latest && ['COMPLETED', 'REFUNDED'].includes(contract.status)) return null;
  return (
    <section className="panel space-y-4 p-6 text-sm print:hidden">
      <h2 className="text-lg font-bold">작업 진행 상황</h2>
      {latest ? (
        <div className="space-y-2">
          <progress
            className="block h-2 w-full accent-blue-700"
            aria-label="현재 작업 진행률"
            max={100}
            value={latest.percent}
          />
          <ProgressRecord entry={latest} />
        </div>
      ) : (
        <p className="text-slate-600">기록된 진행 상황이 없습니다.</p>
      )}
      {!!previous.length && (
        <details>
          <summary className="cursor-pointer text-slate-700">이전 기록 {previous.length}건</summary>
          <ol className="mt-2 divide-y divide-slate-200 rounded-xl bg-slate-50 px-4">
            {previous.map((entry) => (
              <li key={entry.id} className="py-3">
                <ProgressRecord entry={entry} />
              </li>
            ))}
          </ol>
        </details>
      )}
      {canRecord && <ProgressForm id={contract.id} />}
    </section>
  );
}
