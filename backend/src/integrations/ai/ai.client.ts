/*
 * integrations/ai는 프로젝트 설명을 견적 항목으로 변환하고 분석 결과의 형식을 검사한다.
 * 견적 요청의 진입점이다. 환경별 분석 방법을 선택하고 결과에 출처와 작업별 단가를 담는다.
 */

import { env } from '../../config/env.js';
import { resolveAIProvider } from '../../config/features.js';
import { AppError } from '../../middleware/error.middleware.js';
import { getCodexQuote } from './codex.client.js';
import { requestPrivateQuote } from './codex.private.js';
import { extractScope, scopeSchema, suggestWork, type WorkItems } from './estimate.scope.js';

/** 초안과 확인한 작업을 받아 허용된 Codex 실행기 한 곳에만 견적을 요청한다. 실패하면 오류를 그대로 전달한다. */
export async function analyzeDraft(draft: Parameters<typeof extractScope>[0], work?: WorkItems) {
  const provider = resolveAIProvider(env);
  if (provider === 'disabled') {
    throw new AppError(503, 'AI 견적이 설정되지 않았습니다. 예산을 직접 입력해 주세요.');
  }

  // 서비스 밖에서 직접 호출해도 미확정 수량이나 등록되지 않은 작업명이 CLI에 들어가지 않게 한다.
  const selected = work ?? suggestWork(draft);
  const scope = scopeSchema.safeParse({
    features: selected.map((entry) => entry.name),
    skills: extractScope(draft).skills,
    work: selected,
  });
  if (!scope.success) throw new AppError(422, '분석할 기능과 수량을 확인해 주세요.', 'ESTIMATE_SCOPE');
  if (provider === 'codex-private') return requestPrivateQuote(scope.data);
  return getCodexQuote(JSON.stringify(scope.data), env.CODEX_BIN);
}
