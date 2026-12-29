'use client';

/*
 * features/contract-reviews/components 폴더는 완료한 계약에서 거래 상대를 평가하고 양측이 남긴 후기를 보여 준다.
 * 이 파일은 계약 상세에 내 평가와 상대방 평가를 구분해 표시하고 아직 작성하지 않은 회원에게 등록 폼을 제공한다.
 */

import { Star } from 'lucide-react';

import type { Contract } from '@/features/contracts/contract.types';
import { useContractAction } from '@/features/contracts/hooks/useContracts';

import { ReviewForm } from './ReviewForm';

/** 현재 회원이 의뢰인이면 프리랜서를 평가할 항목을, 프리랜서이면 의뢰인을 평가할 항목을 선택해 해당 계약에 후기를 보낸다. */
export function ReviewPanel({ contract, userId }: { contract: Contract; userId: string }) {
  const mutation = useContractAction('리뷰를 등록했어요.');
  const tags =
    contract.clientId === userId
      ? ['책임감', '소통', '기술력', '일정 준수', '품질']
      : ['명확한 요구사항', '신속한 피드백', '원활한 소통', '합리적 일정', '상호 존중'];
  // 상대방이 먼저 후기를 등록했더라도 내가 쓴 후기가 있어야 입력란을 숨긴다.
  const reviewed = contract.reviews.some((review) => review.authorId === userId);
  return (
    <section className="panel space-y-4 p-6 text-sm print:hidden">
      <h2 className="text-lg font-bold">거래 후기</h2>
      {contract.reviews.map((review) => (
        <div key={review.id} className="rounded-xl bg-slate-50 p-4">
          <p className="mb-2 flex items-center gap-1 font-semibold">
            {review.authorId === userId ? '내 평가' : '상대방 평가'} ·{' '}
            <Star size={16} className="fill-amber-400 text-amber-400" aria-hidden />
            {review.rating}점
          </p>
          <p className="break-words whitespace-pre-wrap">{review.comment}</p>
          {!!review.tags?.length && (
            <p className="mt-2 text-xs text-blue-700">{review.tags.join(' · ')}</p>
          )}
        </div>
      ))}
      {!reviewed && (
        <ReviewForm
          busy={mutation.isPending}
          error={mutation.error?.message}
          submitLabel="리뷰 등록"
          tags={tags}
          onSubmit={(body) => mutation.mutate({ path: '/contracts/' + contract.id + '/reviews', body })}
        />
      )}
    </section>
  );
}
