/*
 * integrations/ai는 프로젝트 설명을 견적 항목으로 변환하고 분석 결과의 형식을 검사한다.
 * 비공개 견적 서버를 만든다. 동일 조건의 결과를 재사용하고 동시 실행과 종료 중 새 분석을 막는다.
 */

import { createServer } from 'node:http';

import express from 'express';

import { AppError } from '../../middleware/error.middleware.js';
import { getCodexQuote } from './codex.client.js';
import { type EstimateLine, estimateOutput, matchesWork, sumEstimate } from './estimate.schema.js';
import { scopeSchema } from './estimate.scope.js';

const windowMs = 24 * 60 * 60 * 1000;
const maxRuns = 60;

/** 운영 서버에 설치된 전용 CLI와 실행 제한 시간을 지정해 조건별 단가를 구한다. */
function analyzeScope(prompt: string) {
  return getCodexQuote(prompt, '/opt/workbridge-codex/codex', 45_000);
}

/** 분석 함수를 받아 HTTP 서버를 만든다. 소켓 연결은 진입점에서 처리하므로 테스트에서는 분석 함수를 대체할 수 있다. */
export function createPrivateWorker(analyze = analyzeScope) {
  const app = express();
  app.disable('x-powered-by');
  // 기본 검사 간격은 30초라서 헤더 5초·본문 포함 10초의 수신 기한을 지나도 연결이 오래 남는다.
  const server = createServer(
    { requestTimeout: 10_000, headersTimeout: 5_000, connectionsCheckingInterval: 1_000 },
    app,
  );
  server.maxConnections = 12;
  // 결과와 실행 횟수는 이 서버가 실행되는 동안 메모리에만 남는다. 서버가 재시작하면 이전 기록을 이어받지 않는다.
  const cache = new Map<string, { items: EstimateLine[]; expires: number }>();
  let resetAt = 0;
  let runs = 0;
  let busy = false;

  app.post('/estimate', express.json({ limit: '4kb', inflate: false }), async (req, res) => {
    // 서버가 새 연결을 막아도 기존 연결에서 뒤늦게 본문이 완성될 수 있다. 이때는 분석 횟수를 사용하지 않는다.
    if (!server.listening) return res.sendStatus(503);
    // 실행기에서도 허용 목록을 재검증한다. 임의 프롬프트나 사용자별 데이터는 수신하지 않는다.
    const parsed = scopeSchema.safeParse(req.body);
    if (!parsed.success) return res.sendStatus(400);
    const scope = parsed.data;
    // 기능명만 보내던 이전 요청도 기능당 1건을 명시해 분석 지시와 응답 검증에 같은 단위를 쓴다.
    const work =
      scope.work ?? scope.features.map((name) => ({ name, quantity: 1, unit: '건' as const }));
    // 입력 순서만 다른 같은 견적은 캐시를 공유하도록 항목을 정렬한다.
    const key = JSON.stringify({
      features: scope.features.sort(),
      skills: scope.skills.sort(),
      work: work.sort((a, b) => a.name.localeCompare(b.name, 'ko')),
    });
    const now = Date.now();
    // 첫 요청을 기준으로 24시간을 센다. 그 기간이 지난 뒤 다음 요청이 들어올 때 횟수와 저장한 결과를 함께 초기화한다.
    if (now >= resetAt) {
      resetAt = now + windowMs;
      runs = 0;
      cache.clear();
    }
    // 이미 계산된 결과를 먼저 돌려주면 실행기가 바쁠 때도 같은 요청은 다시 분석할 필요가 없다.
    const hit = cache.get(key);
    if (hit && hit.expires > now) return res.json({ items: hit.items });
    if (busy) return res.sendStatus(429);
    if (runs >= maxRuns) return res.set('X-Quote-Limit', 'daily').sendStatus(429);

    // 실행 직전에 횟수를 올리므로 분석에 실패한 시도도 한도에 포함된다. 저장한 결과를 바로 돌려준 요청은 세지 않는다.
    busy = true;
    runs++;
    try {
      const { items } = estimateOutput.parse(await analyze(key));
      // 다른 조건의 단가나 허용 한도를 넘는 합계가 캐시에 남지 않게 한다.
      if (!matchesWork(items, work)) return res.sendStatus(502);
      if (sumEstimate(items) > 1_000_000_000) return res.sendStatus(502);
      cache.set(key, { items, expires: now + windowMs });
      return res.json({ items });
    } catch (error) {
      const code = error instanceof AppError ? error.code : 'CODEX_INVALID';
      console.warn('Estimate failed', code);
      if (code === 'CODEX_TIMEOUT') return res.sendStatus(504);
      if (error instanceof AppError && error.status === 503) return res.sendStatus(503);
      return res.sendStatus(502);
    } finally {
      busy = false;
    }
  });

  // 잘못된 JSON이나 크기 제한 오류가 분석 함수까지 도달하지 못한 경우에도 내부 오류 내용을 보내지 않는다.
  app.use(
    (_error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      res.sendStatus(400);
    },
  );
  return server;
}
