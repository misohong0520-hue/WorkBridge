/*
 * integrations/ai는 프로젝트 설명을 견적 항목으로 변환하고 분석 결과의 형식을 검사한다.
 * 공개 API에서 내부 견적 실행기로 요청을 보내는 클라이언트다. 반대편 요청 처리는 codex.worker가 맡는다.
 */

import { type IncomingMessage, request } from 'node:http';

import { AppError } from '../../middleware/error.middleware.js';
import { estimateOutput } from './estimate.schema.js';
import { scopeSchema } from './estimate.scope.js';

const workerSocket = '/run/workbridge-codex.sock';
const maxResponseBytes = 64 * 1024;

/** 내부 실행기에 연결할 수 없을 때 경로나 시스템 오류를 숨긴 공통 오류를 만든다. */
function unavailable() {
  return new AppError(
    503,
    '지금은 AI 견적을 제공할 수 없어요. 잠시 후 다시 시도하거나 예산을 직접 입력해 주세요.',
    'CODEX_UNAVAILABLE',
  );
}

/** 실행기의 HTTP 상태를 대기, 시간 초과, 잘못된 결과 등 화면에서 구별할 수 있는 오류로 바꾼다. */
function responseError(status?: number) {
  if (status === 429)
    return new AppError(429, '다른 견적을 분석 중이에요. 잠시 후 다시 시도해 주세요.', 'CODEX_BUSY');
  if (status === 504)
    return new AppError(504, '분석 시간이 초과되었습니다. 다시 시도해 주세요.', 'CODEX_TIMEOUT');
  if (status === 502)
    return new AppError(502, '견적 결과를 확인할 수 없어요. 다시 시도해 주세요.', 'CODEX_INVALID');
  return unavailable();
}

/** 수신 크기를 제한하고 일일 한도 초과를 별도로 처리한 다음 검증한 작업별 견적만 반환한다. */
async function readQuote(response: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  // 응답이 여러 조각으로 도착할 수 있다. 조각마다 크기를 더해 제한을 넘으면 전체를 메모리에 담기 전에 중단한다.
  for await (const chunk of response) {
    size += chunk.length;
    if (size > maxResponseBytes) throw responseError(502);
    chunks.push(chunk);
  }
  if (response.statusCode === 429 && response.headers['x-quote-limit'] === 'daily') {
    throw new AppError(
      429,
      '오늘의 AI 분석 한도에 도달했어요. 예산을 직접 입력하거나 내일 다시 시도해 주세요.',
      'CODEX_DAILY_LIMIT',
    );
  }
  if (response.statusCode !== 200) throw responseError(response.statusCode);
  try {
    const { items } = estimateOutput.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    return { source: 'CODEX' as const, items };
  } catch {
    throw responseError(502);
  }
}

/**
 * 검증한 작업 범위만 내부 Unix 소켓으로 전달하고 제한 시간이 지나면 요청을 중단한다.
 * 소켓 주소와 요청 경로는 서버가 정한다. 브라우저가 임의의 목적지를 지정할 수 없다.
 */
export async function requestPrivateQuote(scope: unknown, socketPath = workerSocket) {
  const payload = JSON.stringify(scopeSchema.parse(scope));
  const signal = AbortSignal.timeout(54_000);
  try {
    // 응답 헤더를 받으면 대기가 끝난다. 실제 견적 본문을 모두 읽고 검사하는 작업은 아래 readQuote에서 이어진다.
    const response = await new Promise<IncomingMessage>((resolve, reject) => {
      const req = request(
        {
          socketPath,
          method: 'POST',
          path: '/estimate',
          agent: false,
          signal,
          // 한글은 한 글자가 여러 바이트를 차지한다. Content-Length에는 글자 수가 아니라 실제로 보내는 바이트 수를 적는다.
          headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
        },
        resolve,
      );
      req.once('error', reject);
      req.end(payload);
    });
    return await readQuote(response);
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (signal.aborted) throw responseError(504);
    throw unavailable();
  }
}
