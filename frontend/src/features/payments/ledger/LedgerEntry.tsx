/*
 * features/payments/ledger 폴더는 의뢰인의 지출, 프리랜서의 수익, 관리자의 정산 내역을 보여 준다.
 * 이 파일은 한 주문의 금액 변화와 환불·정산 상태, 담당자 처리 이력을 시간과 함께 표시한다.
 */

import Link from 'next/link';

import type { Me } from '@/features/auth/useMe';
import { formatDate } from '@/features/contracts/contract.types';
import { formatCurrency } from '@/utils/currency';

import { PaymentStatusBadge } from '../components/PaymentStatusBadge';
import { LedgerActions } from './LedgerActions';
import type { Entry, View } from './TradeLedger';

const refundLabel: Record<string, string> = {
  FAILED: '처리 실패',
  REQUESTED: '접수',
  PROCESSING: '처리 중',
  REFUNDED: '완료',
};

type Props = { item: Entry; view: View; me: Me };

/** 회원에게는 계약 상세 링크를, 관리자에게는 계약 금액과 대조 결과를 제공한다. 주문에 실제로 기록된 승인·환불·정산 내역만 펼쳐 보여 준다. */
export function LedgerEntry({ item, view, me }: Props) {
  return (
    <article className="panel space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1 break-all">
          <h2 className="font-bold">
            {view === 'ADMIN' ? (
              item.title
            ) : (
              <Link className="hover:underline" href={'/contracts/' + item.contractId}>
                {item.title} ↗
              </Link>
            )}
          </h2>
          <p className="text-xs text-slate-600">계약 {item.contractId}</p>
          <p className="text-xs text-slate-600">
            {item.provider === 'TOSS' ? '토스 카드 결제' : '바로 결제'} · 주문 {item.orderId}
          </p>
        </div>
        <PaymentStatusBadge status={item.status} />
      </div>
      <div className="space-y-1 text-sm text-slate-700">
        <p>
          주문 {formatCurrency(item.amount)} · {formatDate(item.createdAt)}
        </p>
        {item.heldAt && (
          <p>
            승인 {formatCurrency(item.amount)} · {formatDate(item.heldAt)}
          </p>
        )}
        {item.refund && (
          <p>
            환불 {formatCurrency(item.refund.amount)} · {refundLabel[item.refund.status]} ·{' '}
            {formatDate(item.refund.processedAt ?? item.refund.createdAt)}
          </p>
        )}
        {item.settlement && (
          <p>
            정산 {formatCurrency(item.settlement.amount)} · 수수료 {item.settlement.feeRate}%{' '}
            {formatCurrency(item.settlement.feeAmount)} · 순지급액{' '}
            {formatCurrency(item.settlement.netAmount)} · {formatDate(item.settlement.createdAt)}
          </p>
        )}
        {item.retryAt && (
          <p className="font-medium text-amber-800">
            결제사 확인 필요 · 재조회 권장 시각 {formatDate(item.retryAt)}
          </p>
        )}
        {view === 'ADMIN' && item.contractAmount != null && (
          <p>
            계약 금액 {formatCurrency(item.contractAmount)} · 적용 수수료율 {item.feeRate}%
          </p>
        )}
        {view === 'ADMIN' && item.lastCheck && (
          <p>
            최근 결제 대조 {item.lastCheck.result} · {formatDate(item.lastCheck.createdAt)}
          </p>
        )}
        {item.mismatch && (
          <p className="font-semibold text-red-700">불일치가 감지되어 담당자의 확인이 필요합니다.</p>
        )}
      </div>
      {item.audit.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer">처리 이력 {item.audit.length}건</summary>
          {item.audit.map((entry, i) => (
            <p key={i}>
              {formatDate(entry.createdAt)} ·{' '}
              {entry.action === 'REFUND:PROCESS' ? '전액 환불 처리 요청' : '토스 재조회 요청'}
            </p>
          ))}
        </details>
      )}
      <LedgerActions view={view} item={item} me={me} />
    </article>
  );
}
