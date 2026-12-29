/*
 * features/estimates/components는 작업 검토와 이력 비교를 제공한다.
 * 이 파일은 현재 예산과 저장된 견적의 차이, 항목별 금액을 표시한다. 반영 여부는 상위 화면에서 결정한다.
 */
import { formatCurrency } from '@/utils/currency';

import type { SavedEstimate } from '../estimate.api';

/** 기준 금액 바로 뒤에 붙일 조사와 차이를 반환한다. 금액이 같으면 차액은 생략한다. */
export function difference(total: number, base: number) {
  const gap = total - base;
  if (!gap) return '과 같은 금액';
  return '보다 ' + formatCurrency(Math.abs(gap)) + (gap > 0 ? ' 높음' : ' 낮음');
}

/** 견적의 원래 작업과 산정 근거를 출력한다. 초기 자료에 없는 단위나 설명은 추정하지 않는다. */
export function EstimateReport({
  estimate,
  budget,
  label,
}: {
  estimate: SavedEstimate;
  budget: number;
  label?: string;
}) {
  return (
    <article className="min-w-0 rounded-xl border bg-white p-4 text-sm wrap-anywhere">
      {label && <h3 className="mb-1 font-semibold text-blue-900">{label}</h3>}
      <p className="text-slate-600">
        {estimate.source} · 초안 {estimate.projectVersion}판 ·{' '}
        {new Date(estimate.createdAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} (KST)
      </p>
      <p className="mt-2 text-xl font-bold">합계 {formatCurrency(estimate.total)}</p>
      <p className="text-blue-900">
        {budget > 0
          ? '현재 예산 ' + formatCurrency(budget) + difference(estimate.total, budget)
          : '현재 예산 미정'}
      </p>
      <ul className="mt-2 divide-y">
        {estimate.items.map((line, index) => (
          <li key={index} className="space-y-1 py-3">
            <div className="flex flex-wrap justify-between gap-1 font-semibold">
              <span>{line.name}</span>
              <span>소계 {formatCurrency(line.quantity * line.unitPrice)}</span>
            </div>
            <p>
              {line.quantity}
              {line.unit ?? ' (단위 미기록)'} × {formatCurrency(line.unitPrice)}
            </p>
            {line.description && <p>{line.description}</p>}
            <p className="text-slate-600">산정 근거 · {line.reason}</p>
          </li>
        ))}
      </ul>
    </article>
  );
}
