/*
 * features/metrics 폴더는 관리자가 기간과 데이터 구분에 따라 서비스 통계를 확인하는 화면을 모은다.
 * 이 파일은 회원·공고·거래 지표와 승인·환불·정산 금액의 집계 기준을 구분해 보여 준다.
 */

import { formatMoney, statusName } from '@/features/contracts/contract.types';
import type { components } from '@/generated/api';

type Metrics = components['schemas']['AdminMetrics'];

/** 현재 상태별 계약 건수를 더해 전체 거래 수를 구한다. 회원과 공고 수는 서버 집계값을 그대로 쓰고 상태별 분포를 함께 보여 준다. */
export function MetricsSummary({ metrics }: { metrics: Metrics }) {
  const { newMembers, postedProjects, contractsByStatus, settlements } = metrics;
  // 상태별 계약 수를 합해 각 상태가 차지하는 비율의 기준을 구한다.
  const total = contractsByStatus.reduce((sum, item) => sum + item.count, 0);
  const stats = [
    ['신규 회원', newMembers.toLocaleString('ko-KR') + '명'],
    ['등록 공고', postedProjects.toLocaleString('ko-KR') + '건'],
    ['신규 거래', total.toLocaleString('ko-KR') + '건'],
    ['수수료 합계', formatMoney(settlements.feeAmount)],
  ];
  return (
    <>
      <dl className="panel grid grid-cols-2 gap-5 p-5 sm:grid-cols-4">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-slate-600">{label}</dt>
            <dd className="mt-1 text-xl font-bold wrap-anywhere tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm leading-6 text-slate-600">
        회원과 공고는 생성일 기준으로 집계하며 거래 상태 필터를 적용하지 않습니다. 초안과 삭제된 공고는
        제외합니다.
      </p>
      <div className="grid gap-5 md:grid-cols-2">
        <section className="panel space-y-5 p-5">
          <h3 className="text-lg font-bold">거래 상태별 건수</h3>
          {total === 0 && (
            <p className="text-sm text-slate-600">선택한 기간에 시작한 거래가 없습니다.</p>
          )}
          {contractsByStatus.map(({ status, count }) => (
            <div key={status}>
              <p className="mb-2 flex justify-between gap-3 text-sm font-medium">
                <span>{statusName[status]}</span>
                <span>{count.toLocaleString('ko-KR')}건</span>
              </p>
              <div aria-hidden className="h-2 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="bg-primary h-full rounded-full"
                  style={{ width: (count / total) * 100 + '%' }}
                />
              </div>
            </div>
          ))}
          <p className="text-sm leading-6 text-slate-600">
            기간 내 생성된 계약을 현재 상태별로 집계합니다.
          </p>
        </section>
        <Amounts metrics={metrics} />
      </div>
    </>
  );
}

/** 승인, 환불, 정산 총액을 각 발생 시점 기준으로 구분한다. 별도 건수가 없는 수수료와 순지급액은 금액만 표시한다. */
function Amounts({ metrics }: { metrics: Metrics }) {
  const { approvals, refunds, settlements } = metrics;
  const rows = [
    { name: '승인', ...approvals },
    { name: '환불', ...refunds },
    { name: '정산 총액', ...settlements },
    { name: '수수료', amount: settlements.feeAmount },
    { name: '순지급액', amount: settlements.netAmount },
  ];
  return (
    <section className="panel space-y-4 p-5">
      <h3 className="text-lg font-bold">결제와 정산</h3>
      <table className="w-full text-right text-sm tabular-nums">
        <caption className="sr-only">처리 완료일 기준 금액과 건수</caption>
        <thead className="text-slate-500">
          <tr>
            <th className="text-left" scope="col">
              항목
            </th>
            <th scope="col">건수</th>
            <th scope="col">금액</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name} className="border-b border-slate-100">
              <th scope="row" className="py-3 text-left font-medium">
                {row.name}
              </th>
              <td>{'count' in row ? row.count.toLocaleString('ko-KR') + '건' : '—'}</td>
              <td className="font-semibold">{formatMoney(row.amount)}</td>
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
