/*
 * integrations/ai는 프로젝트 설명을 견적 항목으로 변환하고 분석 결과의 형식을 검사한다.
 * 견적 요청의 진입점이다. 환경별 분석 방법을 선택하고 결과에 출처와 작업별 단가를 담는다.
 */

import { env } from '../../config/env.js';
import { resolveAIProvider } from '../../config/features.js';
import { AppError } from '../../middleware/error.middleware.js';
import { getCodexQuote } from './codex.client.js';
import { requestPrivateQuote } from './codex.private.js';
import { sanitizeDescription } from './estimate.prompt.js';
import { extractScope, type WorkItems } from './estimate.scope.js';

/** 초안과 확인한 작업을 받아 허용된 Codex 실행기 한 곳에만 견적을 요청한다. 실패하면 오류를 그대로 전달한다. */
export async function analyzeDraft(draft: Parameters<typeof extractScope>[0], work?: WorkItems) {
  const provider = resolveAIProvider(env);
  if (provider === 'disabled') {
    throw new AppError(503, 'AI 견적이 설정되지 않았습니다. 예산을 직접 입력해 주세요.');
  }

  // 사용자가 뺀 기능을 다시 추가하지 않도록 선택한 항목과 수량을 두 실행기 모두에 우선 전달한다.
  if (work) {
    const scope = { features: work.map((w) => w.name), skills: extractScope(draft).skills, work };
    if (provider === 'codex-private') return requestPrivateQuote(scope);
    return getCodexQuote(JSON.stringify(scope), env.CODEX_BIN);
  }

  // 작업 목록을 보내지 않은 요청에서도 운영 워커에는 허용 목록에서 찾은 이름만 보낸다.
  if (provider === 'codex-private') {
    const scope = extractScope(draft);
    if (!scope.features.length) {
      throw new AppError(
        422,
        '분석할 기능을 찾지 못했어요. 예약, 검색 등 필요한 기능을 설명에 적어 주세요.',
        'ESTIMATE_SCOPE',
      );
    }
    return requestPrivateQuote(scope);
  }

  // 개발 PC에서 설명만 보낸 경우 연락처와 링크를 가린 후 로컬 CLI에 전달한다.
  const prompt = JSON.stringify({
    description: sanitizeDescription(draft.description),
    skills: draft.skills.map(sanitizeDescription),
  });
  return getCodexQuote(prompt, env.CODEX_BIN);
}
