/*
 * modules/estimates는 초안을 견적으로 바꾸고 확인한 금액을 예산에 반영한다.
 * 이 파일은 저장이나 외부 호출 없이 분석 대상, 응답 범위와 합계만 검사한다.
 */
import { estimateOutput, matchesWork, sumEstimate } from '../../integrations/ai/estimate.schema.js';
import { inspectWork, type WorkItems } from '../../integrations/ai/estimate.scope.js';
import { AppError } from '../../middleware/error.middleware.js';
import { MAX_BUDGET } from '../projects/project.schema.js';
import { storedLines } from './estimate.schema.js';

/** 선택 목록을 생략하면 미리보기와 같은 범위를 사용한다. 모호한 수량이나 잘린 목록은 직접 검토하도록 안내한다. */
export function resolveWork(draft: Parameters<typeof inspectWork>[0], selected?: WorkItems) {
  const { work, quantityRequired, truncated } = inspectWork(draft);
  if (!work.length) throw new AppError(422, '분석할 기능을 초안에 적어 주세요.', 'ESTIMATE_SCOPE');
  if (!selected && (quantityRequired.length || truncated))
    throw new AppError(422, '분석할 기능과 수량을 확인한 뒤 다시 요청해 주세요.', 'ESTIMATE_SCOPE');
  if (selected?.some((entry) => !work.some((candidate) => candidate.name === entry.name)))
    throw new AppError(422, '초안의 기능 목록을 다시 확인해 주세요.', 'ESTIMATE_SCOPE');
  return selected ?? work;
}

/** 기능과 수량·단위를 대조하고 원화 총액을 다시 계산한다. 응답 순서가 달라도 저장 순서는 동일하게 맞춘다. */
export function calculateEstimate(output: unknown, work: WorkItems) {
  const parsed = estimateOutput.safeParse(output);
  if (!parsed.success || !matchesWork(parsed.data.items, work))
    throw new AppError(
      502,
      '분석 결과의 기능, 수량 또는 단위가 달라요. 다시 시도해 주세요.',
      'CODEX_INVALID',
    );
  const items = parsed.data.items.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const total = sumEstimate(items);
  if (total > MAX_BUDGET) throw new AppError(422, '견적 합계가 허용 범위를 넘었습니다.');
  return { items, total };
}

/** 저장된 항목과 합계가 일치해야 상세 화면에 보여 주거나 예산에 반영한다. 원본은 수정하지 않는다. */
export function validateStoredEstimate({ items, total }: { items: unknown; total: number }) {
  const parsed = storedLines.safeParse(items);
  if (!parsed.success || total > MAX_BUDGET || sumEstimate(parsed.data) !== total) {
    throw new AppError(
      422,
      '저장된 견적의 항목과 합계를 확인할 수 없습니다. 다시 분석해 주세요.',
      'ESTIMATE_INVALID',
    );
  }
  return parsed.data;
}
