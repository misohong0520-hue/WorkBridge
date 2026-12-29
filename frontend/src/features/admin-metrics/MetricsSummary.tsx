/*
 * features/admin-metrics는 관리자가 기간과 자료 구분에 따라 운영 통계를 확인하는 화면을 모은다.
 * 이 파일은 조회한 기간과 선택한 직전 기간의 활동, 거래 상태, 결제·정산 내역을 나란히 표시한다.
 */

import { statusName } from '@/features/contracts/contract.types';
import type { components } from '@/generated/api';
import { formatCurrency } from '@/utils/currency';

type Metrics = components['schemas']['AdminMetrics'];
type Period = components['schemas']['MetricsPeriod'];

/** 같은 기간에 만들어진 계약을 상태별로 더해 전체 계약 수를 구한다. */
function contractCount(period: Period) {
  return period.contractsByStatus.reduce((sum, entry) => sum + entry.count, 0);
}

/** 직전 기간이 있으면 기준값과 차이를 함께 보인다. 직전 값이 0이어도 계산할 수 있도록 실제 증감량을 사용한다. */
function Change({ value, before, unit }: { value: number; before?: number; unit: string }) {
  if (before === undefined) return null;
  const difference = value - before;
  const sign = difference > 0 ? '+' : '';
  const change = difference === 0 ? '변동 없음' : sign + difference.toLocaleString('ko-KR') + unit;
  return (
    <dd className="mt-1 text-sm text-slate-600 tabular-nums">
      직전 {before.toLocaleString('ko-KR')}
      {unit} <span className="font-medium text-slate-800">({change})</span>
    </dd>
  );
}

/** 요약 지표의 집계 기준을 안내하고 거래와 결제 내역을 각 상세 영역에 전달한다. */
export function MetricsSummary({ metrics }: { metrics: Metrics }) {
  const { newMembers, postedProjects, settlements, previous } = metrics;
  const stats = [
    { label: '신규 회원', value: newMembers, before: previous?.newMembers, unit: '명' },
    { label: '등록 공고', value: postedProjects, before: previous?.postedProjects, unit: '건' },
    {
      label: '신규 거래',
      value: contractCount(metrics),
      before: previous && contractCount(previous),
      unit: '건',
    },
    {
      label: '수수료 합계',
      value: settlements.feeAmount,
      before: previous?.settlements.feeAmount,
      unit: '원',
    },
  ];
  return (
    <>
      <dl className="panel grid grid-cols-2 gap-5 p-5 sm:grid-cols-4">
        {stats.map(({ label, value, before, unit }) => (
          <div key={label}>
            <dt className="text-sm text-slate-600">{label}</dt>
            <dd className="mt-1 text-xl font-bold wrap-anywhere tabular-nums">
              {value.toLocaleString('ko-KR')}
              {unit}
            </dd>
            <Change value={value} before={before} unit={unit} />
          </div>
        ))}
      </dl>
      <p className="text-sm leading-6 text-slate-600">
        회원과 공고는 생성일 기준으로 집계하며 거래 상태 필터를 적용하지 않습니다. 초안과 삭제된 공고는
        제외합니다.
      </p>
      <div className="grid gap-5 md:grid-cols-2">
        <ContractCounts metrics={metrics} />
        <Amounts metrics={metrics} />
      </div>
    </>
  );
}

/** 두 기간 중 한쪽에만 있는 상태도 빠뜨리지 않는다. 막대는 이번 조회 기간의 전체 계약 중 해당 상태의 비율이다. */
function ContractCounts({ metrics }: { metrics: Metrics }) {
  const { contractsByStatus, previous } = metrics;
  const total = contractCount(metrics);
  const current = new Map(contractsByStatus.map(({ status, count }) => [status, count]));
  const prior = new Map(previous?.contractsByStatus.map(({ status, count }) => [status, count]));
  const statuses = new Set([...current.keys(), ...prior.keys()]);

  return (
    <section className="panel space-y-5 p-5">
      <h3 className="text-lg font-bold">거래 상태별 건수</h3>
      {total === 0 && <p className="text-sm text-slate-600">선택한 기간에 시작한 거래가 없습니다.</p>}
      {[...statuses].map((status) => {
        const count = current.get(status) ?? 0;
        return (
          <div key={status}>
            <p className="mb-2 flex flex-wrap justify-between gap-2 text-sm font-medium tabular-nums">
              <span>{statusName[status]}</span>
              <span>
                {count.toLocaleString('ko-KR')}건
                {previous && (
                  <span className="ml-2 text-slate-600">
                    직전 {(prior.get(status) ?? 0).toLocaleString('ko-KR')}건
                  </span>
                )}
              </span>
            </p>
            <div aria-hidden className="h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className="bg-primary h-full rounded-full"
                style={{ width: (total ? (count / total) * 100 : 0) + '%' }}
              />
            </div>
          </div>
        );
      })}
      <p className="text-sm leading-6 text-slate-600">
        각 기간에 생성된 계약의 현재 상태입니다. 막대는 조회 기간 내 비중입니다.
      </p>
    </section>
  );
}

/** 금액과 해당 건수를 한 칸에 모은다. 별도 건수가 없는 수수료와 순지급액에는 금액만 표시한다. */
function AmountCell({ amount, count }: { amount: number; count?: number }) {
  return (
    <td className="py-3 pl-2 font-semibold">
      {formatCurrency(amount)}
      {count !== undefined && (
        <span className="block font-normal text-slate-600">{count.toLocaleString('ko-KR')}건</span>
      )}
    </td>
  );
}

/** 계약 생성일과 구별해 승인, 환불, 정산이 각각 처리된 기간의 금액과 건수를 표시한다. */
function Amounts({ metrics }: { metrics: Metrics }) {
  const { previous } = metrics;
  const rows = [
    { name: '승인', current: metrics.approvals, prior: previous?.approvals },
    { name: '환불', current: metrics.refunds, prior: previous?.refunds },
    { name: '정산 총액', current: metrics.settlements, prior: previous?.settlements },
    {
      name: '수수료',
      current: { amount: metrics.settlements.feeAmount },
      prior: previous && { amount: previous.settlements.feeAmount },
    },
    {
      name: '순지급액',
      current: { amount: metrics.settlements.netAmount },
      prior: previous && { amount: previous.settlements.netAmount },
    },
  ];
  return (
    <section className="panel min-w-0 space-y-4 p-5">
      <h3 className="text-lg font-bold">결제와 정산</h3>
      <table className="w-full text-right text-sm tabular-nums">
        <caption className="sr-only">처리 완료일 기준 금액과 건수</caption>
        <thead className="text-slate-600">
          <tr>
            <th className="text-left" scope="col">
              항목
            </th>
            <th scope="col">조회 기간</th>
            {previous && <th scope="col">직전 기간</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ name, current, prior }) => (
            <tr key={name} className="border-b border-slate-100">
              <th scope="row" className="py-3 text-left font-medium whitespace-nowrap">
                {name}
              </th>
              <AmountCell {...current} />
              {prior && <AmountCell {...prior} />}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-sm leading-6 text-slate-600">
        각 금액은 승인일, 환불 완료일, 검수 승인 후 정산일로 집계합니다. 환불된 결제도 최초 승인액에
        포함됩니다.
      </p>
    </section>
  );
}
