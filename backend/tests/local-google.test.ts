/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 개발용 Google 설정이 다른 환경이나 DB 주소를 덮어쓰지 않고 로그인 상태 쿠키가 발급되는지 검사한다.
 */

import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { tradeDatabaseUrl } from './trade-database.js';

vi.mock('dotenv/config', () => ({}));

const dir = mkdtempSync(join(tmpdir(), 'workbridge-google-'));
const file = join(dir, 'google.env');
const web = 'http://localhost:3000';
const api = 'http://localhost:4000';
const integration = process.env.WORKBRIDGE_INTEGRATION === '1';
// 설정을 대체하기 전에 실행기가 제공한 임시 DB 경로와 포트를 검증한다.
const database = integration ? tradeDatabaseUrl('app') : 'postgresql://localhost/workbridge_test';

beforeAll(() => {
  // 실제 Google 설정 대신 다른 환경변수가 섞인 임시 파일로 읽기 범위를 검증한다.
  writeFileSync(
    file,
    [
      'GOOGLE_CLIENT_ID=local-id',
      'GOOGLE_CLIENT_SECRET=local-secret',
      'FRONTEND_ORIGIN=https://other.invalid',
      'BETTER_AUTH_URL=https://other.invalid',
      'DATABASE_URL=postgresql://localhost/other',
    ].join('\n'),
  );
});

beforeEach(() => {
  // 설정을 처음 읽을 때의 결과가 다음 검사에 남지 않도록 모듈 캐시를 비운 뒤 환경을 다시 구성한다.
  vi.resetModules();
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('FRONTEND_ORIGIN', web);
  vi.stubEnv('BETTER_AUTH_URL', api);
  vi.stubEnv('WORKBRIDGE_DEV_GOOGLE_FILE', file);
  vi.stubEnv('DATABASE_URL', database);
  vi.stubEnv('BETTER_AUTH_SECRET', randomUUID());
  vi.stubEnv('ALLOW_MOCK_PAYMENTS', 'false');
  vi.stubEnv('GOOGLE_CLIENT_ID', 'configured-id');
  vi.stubEnv('GOOGLE_CLIENT_SECRET', 'configured-secret');
});

afterEach(() => {
  vi.unstubAllEnvs();
});
afterAll(() => {
  unlinkSync(file);
  rmdirSync(dir);
});

it('개발 환경의 Google 설정은 로그인 키만 바꾸고 웹과 API 주소, DB는 그대로 둔다', async () => {
  const { env } = await import('../src/config/env.js');
  expect(env.GOOGLE_CLIENT_ID).toBe('local-id');
  expect(env.GOOGLE_CLIENT_SECRET).toBe('local-secret');
  expect(env.FRONTEND_ORIGIN).toBe(web);
  expect(env.BETTER_AUTH_URL).toBe(api);
  expect(env.DATABASE_URL).toBe(database);
});

it.each(['test', 'production'])('%s 환경에서는 개발용 Google 파일을 무시한다', async (mode) => {
  vi.stubEnv('NODE_ENV', mode);
  vi.stubEnv('FRONTEND_ORIGIN', 'https://workbridge.example');
  vi.stubEnv('BETTER_AUTH_URL', 'https://workbridge.example');
  const { env } = await import('../src/config/env.js');
  expect(env.GOOGLE_CLIENT_ID).toBe('configured-id');
  expect(env.GOOGLE_CLIENT_SECRET).toBe('configured-secret');
});

it.runIf(integration)(
  '로컬 Google 인증은 기본 API로 돌아오고 취소 시 3000번 로그인 화면으로 복귀한다',
  async () => {
    const { prisma } = await import('../src/lib/prisma.js');
    try {
      const { app } = await import('../src/app.js');
      const start = await request(app)
        .post('/api/auth/sign-in/social')
        .set('Origin', web)
        .send({ provider: 'google', callbackURL: web + '/projects', errorCallbackURL: web + '/sign-in' })
        .expect(200);
      const url = new URL(start.body.url);
      expect(url.searchParams.get('client_id')).toBe('local-id');
      expect(url.searchParams.get('redirect_uri')).toBe(api + '/api/auth/callback/google');
      const state = url.searchParams.get('state');
      expect(state).toBeTruthy();
      const cookies: string | string[] = start.headers['set-cookie'] ?? [];
      // 여러 쿠키 중 다음 인증 단계에 필요한 로그인 상태 쿠키를 찾아 검사한다.
      const cookie = [cookies].flat().find((item) => item.startsWith('workbridge.state='));
      if (!cookie) throw new Error('로컬 Google 요청 쿠키가 없습니다.');
      const result = await request(app)
        .get('/api/auth/callback/google')
        .set('Cookie', cookie.split(';')[0])
        .query({ state, error: 'access_denied' })
        .expect(302);
      const target = new URL(result.headers.location);
      expect(target.origin + target.pathname).toBe(web + '/sign-in');
      expect(target.searchParams.get('error')).toBe('access_denied');
    } finally {
      await prisma.$disconnect();
    }
  },
  30_000,
);
