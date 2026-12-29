/*
 * features/practice-trades 폴더는 예시 상대와 진행하는 거래를 회원별 개인 기록으로 관리한다.
 * 이 파일은 결제 후 확인할 수 있는 금액과 납품 내용, 거래가 끝난 뒤 양측의 후기를 보여 준다.
 */

import { BadgeCheck, Star } from 'lucide-react';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { formatMoney } from '@/features/contracts/contract.types';

import type { Practice } from './practice';

/** 결제 전에는 영수증을 숨긴다. 수수료와 순지급액이 둘 다 기록된 경우에만 정산 완료로 표시하고 후기를 마치면 양측 평가를 공개한다. */
export function PracticeReceipt({ trade }: { trade: Practice }) {
  if (!trade.provider || trade.status === 'SIGNED' || trade.status === 'SIGNING') return null;
  // 수수료가 0원인 거래도 정산이 끝났을 수 있다. 금액의 크기 대신 값이 아직 없는 상태(null)인지 확인한다.
  const settled = trade.net !== null && trade.fee !== null;
  return (
    <>
      <section className="panel space-y-4 p-5 sm:p-7">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <BadgeCheck size={20} aria-hidden className="text-emerald-700" />
          {settled ? '정산 완료' : '결제 완료'}
        </h2>
        <p className="text-sm text-slate-600">
          {trade.provider === 'TOSS' ? '토스페이먼츠 · 카드' : '바로 결제'} ·{' '}
          {settled ? '검수가 끝나 정산 금액이 확정됐습니다.' : '검수 후 정산 금액이 확정됩니다.'}
        </p>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between">
            <dt>결제 금액</dt>
            <dd>{formatMoney(trade.amount)}</dd>
          </div>
          {trade.net !== null && trade.fee !== null && (
            <>
              <div className="flex justify-between">
                <dt>수수료 (10%)</dt>
                <dd>−{formatMoney(trade.fee)}</dd>
              </div>
              <div className="flex justify-between border-t pt-3 text-base font-bold text-blue-800">
                <dt>프리랜서 정산액</dt>
                <dd>{formatMoney(trade.net)}</dd>
              </div>
            </>
          )}
        </dl>
        {trade.delivery && (
          <div className="rounded-xl bg-slate-50 p-4 text-sm">
            <h3 className="font-bold">
              {trade.kind === 'DIRECT' ? '납품 내용' : '내 납품 · 검수 승인'}
            </h3>
            <p className="mt-2 leading-6 whitespace-pre-wrap text-slate-700">{trade.delivery}</p>
          </div>
        )}
      </section>
      {trade.status === 'REVIEWED' && (
        <section className="panel space-y-4 p-5 sm:p-7">
          <h2 className="text-lg font-bold">상호 후기</h2>
          <Review author="내가 남긴 후기" rating={trade.rating} comment={trade.comment} />
          <Review
            author={trade.counterpart + ' · 자동 후기'}
            rating={trade.partnerRating}
            comment={trade.partnerComment}
          />
          <Button asChild variant="outline">
            <Link href="/contracts">내 계약 보기</Link>
          </Button>
        </section>
      )}
    </>
  );
}

/** 작성자 표시, 별점과 본문을 한 묶음으로 그린다. 내 후기와 상대의 자동 후기에 같은 배치를 사용한다. */
function Review({
  author,
  rating,
  comment,
}: {
  author: string;
  rating: number | null;
  comment: string | null;
}) {
  return (
    <article className="border-t pt-4">
      <h3 className="flex flex-wrap items-center gap-2 font-semibold">
        {author}
        <span className="inline-flex items-center gap-1 text-sm">
          <Star aria-hidden size={16} className="fill-amber-400 text-amber-500" />
          {rating}점
        </span>
      </h3>
      <p className="mt-2 leading-7 whitespace-pre-wrap text-slate-700">{comment}</p>
    </article>
  );
}
