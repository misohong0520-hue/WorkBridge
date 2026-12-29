/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * Codex가 설치되지 않아도 로그인 확인과 입력 전송, 비활성 설정과 실행 실패 시 동작을 검사한다.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { env } from '../src/config/env.js';
import { analyzeDraft } from '../src/integrations/ai/ai.client.js';
import { requestPrivateQuote } from '../src/integrations/ai/codex.private.js';

type Callback = (error: unknown, stdout: string, stderr: string) => void;
type Options = { cwd: string; env: NodeJS.ProcessEnv; shell: boolean; timeout: number };
type Exec = (bin: string, args: string[], options: Options, done: Callback) => unknown;
// 모듈을 읽기 전에 프로세스 실행 함수를 교체해 실제 명령이 실행되지 않도록 한다.
const execFile = vi.hoisted(() => vi.fn<Exec>());
vi.mock('node:child_process', async (original) => ({
  ...(await original<typeof import('node:child_process')>()),
  execFile,
}));
// 개발 주소만 사용하는 가짜 설정을 만들고 운영용 소켓으로 요청이 넘어가는지도 감시한다.
vi.mock('../src/integrations/ai/codex.private.js', () => ({ requestPrivateQuote: vi.fn() }));
vi.mock('../src/config/env.js', () => ({
  env: {
    NODE_ENV: 'development',
    AI_PROVIDER: 'codex',
    FRONTEND_ORIGIN: 'http://localhost:3000',
    BETTER_AUTH_URL: 'http://localhost:4000',
  },
}));

const draft = {
  description: '검색 2화면 개발 && echo test 010-1234-0000',
  skills: ['React', 'hidden@example.com', 'https://private.test/project'],
};
const item = {
  name: '검색',
  unit: '화면',
  description: '검색 결과 표시',
  unitPrice: 120_000,
  quantity: 2,
  reason: '목록과 필터',
};
const loggedIn = 'Logged in using ChatGPT';
const fetchStub = vi.fn();

/** CLI의 표준 출력과 오류, 종료 결과를 지정해 성공과 실패 상황을 각각 재현한다. */
function reply(stdout: string, stderr = '', error: unknown = null) {
  // 한 번의 CLI 실행에 한 응답을 예약한다. 로그인 확인과 견적 실행에 각각 다른 출력을 줄 수 있다.
  execFile.mockImplementationOnce((_bin, _args, _options, done) => {
    done(error, stdout, stderr);
    return {};
  });
}

// 로컬 실행 경로에서 외부 통신이 발생하면 실제 요청 없이 호출 기록만 남긴다.
beforeEach(() => {
  vi.stubGlobal('fetch', fetchStub);
  // 구분하기 쉬운 값을 심어 두고 CLI 실행 환경에 서버의 비밀값이 따라가지 않는지 확인한다.
  vi.stubEnv('BETTER_AUTH_SECRET', 'must-not-be-inherited');
  vi.stubEnv('DATABASE_URL', 'must-not-be-inherited');
});
// 실패한 요청도 다른 경로로 다시 보내지 않아야 한다. 검사마다 로컬 실행 설정을 복구한다.
afterEach(() => {
  env.AI_PROVIDER = 'codex';
  execFile.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  expect(fetchStub).not.toHaveBeenCalled();
  expect(requestPrivateQuote).not.toHaveBeenCalled();
});

// 작업을 직접 선택한 요청도 같은 설정 검사를 거쳐야 분석을 시작할 수 있다.
it.each([undefined, 'disabled'] as const)('견적 설정이 %s이면 분석을 시작하지 않는다', async (mode) => {
  env.AI_PROVIDER = mode;
  await expect(analyzeDraft(draft)).rejects.toMatchObject({ status: 503 });
  await expect(analyzeDraft(draft, [{ name: '검색', quantity: 2, unit: '화면' }])).rejects.toMatchObject(
    { status: 503 },
  );
  expect(execFile).not.toHaveBeenCalled();
});

// 직접 호출해도 수량을 확정할 수 없거나 기능명이 허용 목록에 없으면 로그인 확인조차 시작하지 않는다.
it('수량 확인이 필요하거나 등록되지 않은 작업이면 로컬 CLI를 실행하지 않는다', async () => {
  const invalid = { status: 422, code: 'ESTIMATE_SCOPE' };
  await expect(analyzeDraft({ ...draft, description: '예약 3~5건' })).rejects.toMatchObject(invalid);
  await expect(
    analyzeDraft(draft, [{ name: '등록되지 않은 작업', quantity: 1, unit: '건' }]),
  ).rejects.toMatchObject(invalid);
  expect(execFile).not.toHaveBeenCalled();
});

it('로그인 상태와 스키마를 확인하고 허용된 작업과 기술만 표준 입력으로 전달한다', async () => {
  reply('', loggedIn);
  const stdin = vi.fn();
  let schema: unknown;
  execFile.mockImplementationOnce((_bin, _args, options, done) => {
    schema = JSON.parse(readFileSync(join(options.cwd, 'estimate.json'), 'utf8'));
    done(null, JSON.stringify({ items: [item], total: 1 }), '');
    return { stdin: { on: vi.fn(), end: stdin } };
  });
  const pending = analyzeDraft(draft);
  await expect(analyzeDraft(draft)).rejects.toMatchObject({ status: 429, code: 'CODEX_BUSY' });
  await expect(pending).resolves.toEqual({ source: 'CODEX', items: [item] });
  expect(execFile.mock.calls[0][1]).toEqual(['login', 'status']);
  const [, args, options] = execFile.mock.calls[1];
  expect(args).toEqual(
    expect.arrayContaining([
      'exec',
      'read-only',
      '--ephemeral',
      '--output-schema',
      '--ignore-user-config',
    ]),
  );
  expect(args.join(' ')).not.toMatch(/검색|echo test/);
  expect(options).toMatchObject({ shell: false, timeout: 90_000 });
  // 로그인 확인과 실제 분석 모두 같은 비밀값 제외 규칙을 지켜야 한다.
  for (const [, , command] of execFile.mock.calls) {
    expect(command.env).not.toHaveProperty('BETTER_AUTH_SECRET');
    expect(command.env).not.toHaveProperty('DATABASE_URL');
  }
  const input = stdin.mock.calls[0][0];
  expect(JSON.parse(input.split('\n').at(-1))).toEqual({
    features: ['검색'],
    skills: ['React'],
    work: [{ name: '검색', quantity: 2, unit: '화면' }],
  });
  expect(input).toContain('React');
  expect(input).not.toMatch(/private\.test|example\.com|010-1234/);
  expect(schema).toMatchObject({ properties: { items: { type: 'array' } } });
  expect(existsSync(options.cwd)).toBe(false);
});

// 선택에서 뺀 로그인 기능과 초안 원문이 CLI에 넘어가지 않도록 표준 입력의 마지막 줄을 검사한다.
it('작업을 선택하면 해당 기능과 수량·단위, 허용된 기술만 로컬 Codex에 보낸다', async () => {
  reply(loggedIn);
  const stdin = vi.fn();
  // CLI 대신 분석 결과를 돌려주고 서버가 보낸 내용을 기록한다.
  execFile.mockImplementationOnce((_bin, _args, _options, done) => {
    done(null, JSON.stringify({ items: [item] }), '');
    return { stdin: { on: vi.fn(), end: stdin } };
  });
  const work = [{ name: '검색', quantity: 2, unit: '화면' as const }];
  const scoped = { ...draft, description: '로그인과 검색 화면을 개발합니다.' };
  await expect(analyzeDraft(scoped, work)).resolves.toEqual({ source: 'CODEX', items: [item] });
  const scope = JSON.parse(stdin.mock.calls[0][0].split('\n').at(-1));
  expect(scope).toEqual({ features: ['검색'], skills: ['React'], work });
});

it.each([
  ['실행 파일 없음', { code: 'ENOENT' }, 'CODEX_BINARY'],
  ['API 키 로그인', null, 'CODEX_LOGIN'],
  ['로그인 만료', { code: 1 }, 'CODEX_LOGIN'],
] as const)('%s 상태에서는 분석을 시작하지 않는다', async (_reason, error, code) => {
  reply('', 'Logged in using an API key', error);
  await expect(analyzeDraft(draft)).rejects.toMatchObject({ status: 503, code });
  expect(execFile).toHaveBeenCalledTimes(1);
});

it.each([
  '401 Unauthorized: invalidated OAuth token',
  '401 Unauthorized:\n{"error":{"code":"token_invalidated"}}',
  'Your refresh token has been revoked. Please sign in again.',
  'refresh_token_revoked',
])('로그인 확인 이후 실행 중 인증이 취소되면 재로그인을 안내한다 (%s)', async (stderr) => {
  reply(loggedIn);
  reply('', stderr + ' private details', { code: 1 });
  await expect(analyzeDraft(draft)).rejects.toMatchObject({
    status: 503,
    code: 'CODEX_LOGIN',
    message: expect.not.stringContaining('private details'),
  });
  expect(execFile).toHaveBeenCalledTimes(2);
});

it.each([
  ['형식 오류', 'invalid', null, '', 'CODEX_INVALID'],
  ['음수 단가', JSON.stringify({ items: [{ ...item, unitPrice: -1 }] }), null, '', 'CODEX_INVALID'],
  ['시간 초과', '', { killed: true }, '', 'CODEX_TIMEOUT'],
  ['한도 초과', '', { code: 1 }, 'out of credits', 'CODEX_QUOTA'],
  ['다른 401 오류', '', { code: 1 }, '401 Unauthorized: proxy error', 'CODEX_FAILED'],
  ['일시적 갱신 실패', '', { code: 1 }, 'refresh token request timed out', 'CODEX_FAILED'],
  ['실행 오류', '', { code: 1 }, 'failed', 'CODEX_FAILED'],
] as const)(
  '%s 시 원문 노출이나 공급자 전환 없이 오류를 반환한다',
  async (_reason, stdout, error, stderr, code) => {
    reply(loggedIn);
    reply(stdout, stderr + ' private details', error);
    await expect(analyzeDraft(draft)).rejects.toMatchObject({
      code,
      message: expect.not.stringContaining('private details'),
    });
    expect(execFile).toHaveBeenCalledTimes(2);
  },
);
