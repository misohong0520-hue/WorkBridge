/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 외부 CLI를 호출하지 않고 로컬 소켓을 통해 입력 제한과 견적 결과 재사용을 검증한다.
 */

import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import request from 'supertest';
import { afterEach, expect, it, vi } from 'vitest';

import { analyzeDraft } from '../src/integrations/ai/ai.client.js';
import { requestPrivateQuote } from '../src/integrations/ai/codex.private.js';
import { createPrivateWorker } from '../src/integrations/ai/codex.worker.js';
import { AppError } from '../src/middleware/error.middleware.js';

// 운영 모드의 설정만 흉내 내고 테스트용 소켓과 분석 함수는 아래에서 따로 준비한다.
vi.mock('../src/config/env.js', () => ({
  env: { NODE_ENV: 'production', AI_PROVIDER: 'codex-private' },
}));

const item = {
  name: '검색',
  unit: '건' as const,
  description: '검색 기능',
  unitPrice: 200000,
  quantity: 1,
  reason: '검색과 결과',
};
const scope = { features: ['검색', '로그인'], skills: ['React'] };
const login = { ...item, name: '로그인', description: '회원 로그인' };
const quote = { source: 'CODEX' as const, items: [item, login] };
const uniqueName = 'wb-' + randomUUID();
const socket = process.platform === 'win32' ? '\\\\.\\pipe\\' + uniqueName : join(tmpdir(), uniqueName);

/** 같은 작업 범위에 대한 실제 분석 호출 수를 확인할 수 있도록 고정된 견적을 돌려준다. */
const analyze = vi.fn(async (_prompt: string) => quote);
let server: ReturnType<typeof createPrivateWorker>;

/** 테스트용 분석 함수를 주입한 서버를 열어 비공개 클라이언트가 연결할 소켓을 준비한다. */
async function startWorker() {
  server = createPrivateWorker(analyze);
  server.listen(socket);
  await once(server, 'listening');
}
afterEach(async () => {
  vi.restoreAllMocks();
  analyze.mockReset();
  vi.useRealTimers();
  if (server?.listening) {
    server.close();
    await once(server, 'close');
  }
});

it('전용 소켓을 통해 허용된 범위만 전송하고 같은 범위는 한 번만 분석한다', async () => {
  await startWorker();
  await expect(requestPrivateQuote(scope, socket)).resolves.toEqual(quote);
  await expect(requestPrivateQuote({ ...scope, features: ['로그인', '검색'] }, socket)).resolves.toEqual(
    quote,
  );
  // 같은 수량을 직접 지정해도 첫 요청과 같은 작업이므로 다시 실행하지 않는다.
  const work = scope.features.map((name) => ({ name, quantity: 1, unit: '건' }));
  await expect(requestPrivateQuote({ ...scope, work }, socket)).resolves.toEqual(quote);
  expect(analyze).toHaveBeenCalledTimes(1);
  expect(JSON.parse(analyze.mock.calls[0][0])).toEqual({ ...scope, work });
});

it('목록을 생략해도 다른 기능을 캐시하지 않고 선택한 단위가 다르면 거절한다', async () => {
  server = createPrivateWorker(analyze);
  analyze.mockResolvedValueOnce({ ...quote, items: [item] });
  await request(server).post('/estimate').send(scope).expect(502);
  await request(server).post('/estimate').send(scope).expect(200);
  await request(server)
    .post('/estimate')
    .send({ ...scope, work: scope.features.map((name) => ({ name, quantity: 1, unit: '시간' })) })
    .expect(502);
  expect(analyze).toHaveBeenCalledTimes(3);
});

it('실행기는 임의 명령이나 미등록 기능을 거부한다', async () => {
  server = createPrivateWorker(analyze);
  await request(server)
    .post('/estimate')
    .send({ ...scope, prompt: 'anything' })
    .expect(400);
  await request(server)
    .post('/estimate')
    .send({ ...scope, features: ['unknown'] })
    .expect(400);
  await request(server)
    .post('/estimate')
    .send({ ...scope, features: ['x'.repeat(5000)] })
    .expect(400);
  expect(analyze).not.toHaveBeenCalled();
});

it('분석 중 중복 실행을 차단하고 종료되면 다시 사용한다', async () => {
  await startWorker();
  // 완료 함수를 보관해 첫 분석을 일부러 대기시킨다. 두 번째 요청의 거절을 확인한 뒤 finish로 첫 분석을 끝낸다.
  let finish!: (result: typeof quote) => void;
  const hold = new Promise<typeof quote>((resolve) => {
    finish = resolve;
  });
  analyze.mockReturnValueOnce(hold);
  const pending = requestPrivateQuote(scope, socket);
  await vi.waitFor(() => expect(analyze).toHaveBeenCalledOnce());
  await expect(requestPrivateQuote(scope, socket)).rejects.toMatchObject({ code: 'CODEX_BUSY' });
  finish(quote);
  await expect(pending).resolves.toEqual(quote);
});

it('오류 원문은 숨기고 시간 초과·잘못된 합계를 캐시하지 않는다', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  await startWorker();
  analyze.mockRejectedValueOnce(new AppError(504, 'internal detail', 'CODEX_TIMEOUT'));
  await expect(requestPrivateQuote(scope, socket)).rejects.toMatchObject({
    code: 'CODEX_TIMEOUT',
    message: expect.not.stringContaining('internal detail'),
  });
  analyze.mockResolvedValueOnce({
    source: 'CODEX',
    items: [{ ...item, unitPrice: 999_999_999 }, login],
  });
  await expect(requestPrivateQuote(scope, socket)).rejects.toMatchObject({ code: 'CODEX_INVALID' });
  await expect(requestPrivateQuote(scope, socket)).resolves.toEqual(quote);
});

it('24시간 실행 한도를 지키고 기간이 지나면 새로 분석한다', async () => {
  // 현재 날짜만 바꾸면 실제로 하루를 기다릴 필요가 없다. 소켓 통신에 쓰는 타이머는 그대로 동작한다.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  await startWorker();
  // 성공한 결과는 재사용되므로 매번 실패시켜 실행 횟수를 채운다. 실패도 하루 한도에 포함된다.
  analyze.mockRejectedValue(new Error('failed'));
  for (let i = 0; i < 60; i++) {
    await expect(requestPrivateQuote(scope, socket)).rejects.toMatchObject({ code: 'CODEX_INVALID' });
  }
  await expect(requestPrivateQuote(scope, socket)).rejects.toMatchObject({ code: 'CODEX_DAILY_LIMIT' });
  expect(analyze).toHaveBeenCalledTimes(60);
  vi.setSystemTime(Date.now() + 86400001);
  analyze.mockResolvedValue(quote);
  await expect(requestPrivateQuote(scope, socket)).resolves.toEqual(quote);
  expect(analyze).toHaveBeenCalledTimes(61);
});

it('실행기 연결 실패나 범위 누락 시 다른 경로로 재시도하지 않는다', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected'));
  await expect(requestPrivateQuote(scope, socket)).rejects.toMatchObject({ code: 'CODEX_UNAVAILABLE' });
  await expect(analyzeDraft({ description: '미정', skills: [] })).rejects.toMatchObject({
    status: 422,
    code: 'ESTIMATE_SCOPE',
  });
  expect(fetchMock).not.toHaveBeenCalled();
});
