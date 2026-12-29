/*
 * modules/payments 폴더는 계약 대금의 주문·승인과 환불을 처리하고 지출·수익·정산 내역을 제공한다.
 * 이 파일은 역할에 따라 조회할 거래를 정하고, 기간별 합계와 금액·상태 불일치 여부를 계산한다. 관리자 재조회 사유도 기록한다.
 */

import { env } from '../../config/env.js';
import { resolvePaymentProvider } from '../../config/features.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { settlementNetAmount } from '../contracts/settlement.js';
import type { LedgerQuery } from './ledger.schema.js';
import { canProcessRefund, canRequestRefund, requirePaymentAccess } from './payment.access.js';
import { syncToss } from './payment-sync.service.js';

type View = 'CLIENT' | 'FREELANCER' | 'ADMIN';
const fields = {
  id: true,
  contractId: true,
  amount: true,
  provider: true,
  status: true,
  orderId: true,
  createdAt: true,
  heldAt: true,
  retryAt: true,
  checkReason: true,
  contract: {
    select: {
      clientId: true,
      amount: true,
      status: true,
      feeRate: true,
      project: { select: { title: true } },
    },
  },
  settlement: {
    select: { createdAt: true, amount: true, feeRate: true, feeAmount: true, netAmount: true },
  },
  refunds: {
    select: { id: true, status: true, amount: true, createdAt: true, processedAt: true },
    orderBy: { createdAt: 'desc' },
  },
  events: {
    take: 1,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { result: true, createdAt: true },
  },
  _count: { select: { events: { where: { result: 'MISMATCH' } } } },
} satisfies Prisma.PaymentSelect;
type Row = Prisma.PaymentGetPayload<{ select: typeof fields }>;

/** 한국 시각으로 시작일과 종료일을 모두 포함하는 날짜 검사 함수를 만든다. 시각이 없는 사건은 집계에서 제외한다. */
function period(query: LedgerQuery) {
  const start = query.from ? new Date(query.from + 'T00:00:00+09:00') : null;
  const end = query.to ? new Date(query.to + 'T23:59:59.999+09:00') : null;
  // 두 날짜를 기억하는 함수를 돌려준다. 이 함수에 승인일, 환불일 등을 하나씩 넣어 같은 기간 기준을 적용한다.
  return (value: Date | null | undefined) =>
    Boolean(value && (!start || value >= start) && (!end || value <= end));
}

/** 기간 안의 승인액에서 환불액을 빼 순지출을 구한다. 보관 중인 금액과 정산된 총액·수수료·순지급액은 따로 합산한다. */
function summarize(rows: Row[], includes: ReturnType<typeof period>) {
  const total = {
    approvedAmount: 0,
    refundedAmount: 0,
    spentAmount: 0,
    heldAmount: 0,
    grossAmount: 0,
    feeAmount: 0,
    netAmount: 0,
  };
  // 승인과 환불, 정산은 서로 다른 달에 일어날 수 있다. 각 금액은 그 일이 실제로 일어난 날짜에 더한다.
  for (const row of rows) {
    if (includes(row.heldAt)) {
      total.approvedAmount += row.amount;
      if (['HELD', 'REFUND_PENDING'].includes(row.status)) total.heldAmount += row.amount;
    }
    for (const refund of row.refunds) {
      if (refund.status === 'REFUNDED' && includes(refund.processedAt))
        total.refundedAmount += refund.amount;
    }
    const paid = row.settlement;
    if (paid && includes(paid.createdAt)) {
      total.grossAmount += paid.amount;
      total.feeAmount += paid.feeAmount;
      total.netAmount += settlementNetAmount(paid);
    }
  }
  // 예를 들어 지난달 승인한 주문을 이번 달에 환불하면 이번 달 순지출은 음수일 수도 있다.
  total.spentAmount = total.approvedAmount - total.refundedAmount;
  return total;
}

/** 결제 한 건에 최신 환불·점검 정보를 붙인다. 계약 금액, 정산 내역, 환불 상태나 과거 대조 기록에 차이가 있으면 표시한다. */
function formatItem(row: Row) {
  const { id: paymentId, contract, events, _count, refunds, settlement, ...item } = row;
  const paid = settlement ? { ...settlement, netAmount: settlementNetAmount(settlement) } : null;
  // 지급이 끝났다면 정산 기록이 있어야 한다. 또한 프리랜서에게 돌아가는 순지급액과 수수료를 더하면 원래 결제액이어야 한다.
  const settlementMismatch = paid
    ? row.status !== 'RELEASED' ||
      paid.amount !== row.amount ||
      paid.netAmount + paid.feeAmount !== row.amount ||
      paid.feeRate !== contract.feeRate
    : row.status === 'RELEASED';
  const refundMismatch = (row.status === 'REFUNDED') !== (refunds[0]?.status === 'REFUNDED');
  const mismatch =
    _count.events > 0 ||
    row.checkReason === 'PG_MISMATCH' ||
    contract.amount !== row.amount ||
    settlementMismatch ||
    refundMismatch;
  return {
    ...item,
    paymentId,
    title: contract.project.title,
    contractAmount: contract.amount,
    lastCheck: events[0] ?? null,
    feeRate: contract.feeRate,
    refund: refunds[0] ?? null,
    settlement: paid,
    mismatch,
  };
}

/** 의뢰인 지출, 프리랜서 수익, 관리자 정산 화면에 맞게 주문을 조회한다. 선택한 조건에 맞는 목록과 합계를 함께 반환한다. */
export function ledger(userId: string, view: View, query: LedgerQuery) {
  return withActor(userId, async (tx) => {
    const access = view === 'ADMIN' ? await requirePaymentAccess(tx, 'LIST') : null;
    // 결제가 비활성화된 환경에서도 과거 내역은 조회하고 새 환불 작업만 닫는다.
    const provider = resolvePaymentProvider(env);
    // 한 회원이 계약마다 다른 역할을 맡을 수 있어 각 화면에서 본인이 어떤 당사자인지를 조건으로 쓴다.
    let contract: Prisma.ContractWhereInput = {};
    if (view === 'CLIENT') contract = { clientId: userId };
    if (view === 'FREELANCER') contract = { freelancerId: userId };
    const includes = period(query);
    const payments = await tx.payment.findMany({
      where: { contractId: query.contractId, status: query.status, contract },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: fields,
    });
    // 주문 생성일이 기간보다 앞서도 해당 기간에 승인·정산·환불이 있었다면 목록에 포함한다.
    const visible = payments.filter(
      (row) =>
        includes(row.createdAt) ||
        includes(row.heldAt) ||
        includes(row.settlement?.createdAt) ||
        row.refunds.some((r) => includes(r.createdAt) || includes(r.processedAt)),
    );
    const rows = query.mismatch ? visible.filter((row) => formatItem(row).mismatch) : visible;
    const items = rows.map(formatItem);
    const summary = summarize(rows, includes);
    // 관리 이력은 결제 ID나 환불 ID에 연결된다. 관리자가 조회할 때만 두 종류의 기록을 찾아 같은 주문에 붙인다.
    const targets = rows.flatMap((r) => [r.id, ...r.refunds.map((f) => f.id)]);
    const history =
      view === 'ADMIN'
        ? await tx.auditEntry.findMany({
            where: { targetId: { in: targets }, action: { in: ['SETTLEMENT:CHECK', 'REFUND:PROCESS'] } },
            select: { targetId: true, action: true, createdAt: true },
            orderBy: { createdAt: 'desc' },
          })
        : [];
    return {
      summary,
      items: items.map(({ paymentId, ...item }, i) => {
        const row = rows[i];
        // 한 주문에 딸린 결제 대조 기록과 여러 환불 요청의 처리 이력만 골라 이 행에 표시한다.
        const audit = history
          .filter((h) => h.targetId === paymentId || row.refunds.some((f) => f.id === h.targetId))
          .map(({ action, createdAt }) => ({ action, createdAt }));
        // 의뢰인 ID를 공개하지 않고 본인 주문과 다른 담당자의 처리 중인 주문에서 환불 버튼을 숨긴다.
        const canRequest =
          view === 'CLIENT' && !item.mismatch && canRequestRefund(row, row.contract, provider);
        const canProcess =
          !!access?.refunds && canProcessRefund(row, row.contract.clientId === userId, provider);
        return { ...item, audit, canRequestRefund: canRequest, canProcessRefund: canProcess };
      }),
    };
  });
}

/** 토스에 승인 요청을 보낸 주문인지 확인하고 담당자와 재조회 사유를 저장한다. 기록을 확정한 뒤 토스와 상태를 대조한다. */
export async function recheck(actorId: string, orderId: string, reason: string) {
  const order = await withActor(actorId, async (tx) => {
    await requirePaymentAccess(tx, 'SETTLEMENTS');
    const payment = await tx.payment.findUnique({ where: { orderId } });
    if (!payment) throw new AppError(404, '주문을 찾을 수 없습니다.');
    if (!payment.paymentKey || payment.provider !== 'TOSS')
      throw new AppError(409, '토스에 결제 승인을 요청한 거래만 다시 조회할 수 있습니다.');
    await tx.auditEntry.create({
      data: { action: 'SETTLEMENT:CHECK', targetId: payment.id, actorId, reason },
    });
    return { paymentKey: payment.paymentKey };
  });
  await syncToss(orderId, order.paymentKey);
  return { status: 'CHECKED' };
}
