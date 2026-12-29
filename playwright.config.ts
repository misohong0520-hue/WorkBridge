/*
 * 프로젝트 루트에서 프런트엔드와 백엔드가 함께 쓰는 개발 도구를 설정한다.
 * 브라우저 검증용 서버를 별도 포트와 임시 DB로 실행하고 요청이 해당 서버로만 향하게 설정한다.
 */

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { chromium, defineConfig } from '@playwright/test';

import { tradeDatabaseUrl } from './backend/tests/trade-database';

// 설정 파일을 읽는 단계에서 실행기 전용 DB인지 확인해야 잘못된 서버를 시작하지 않는다.
const databaseUrl = tradeDatabaseUrl('app');
const web = 'http://localhost:3101';
const api = 'http://localhost:4101';
// 마켓 계정의 임시 비밀번호는 검사 코드만 사용한다. 서버는 실행기에서 넘겨받은 환경을 그대로 상속하지 않게 한다.
const serverEnv = { WORKBRIDGE_MARKET_TEST_PASSWORD: '', MIGRATION_DATABASE_URL: '' };
// 마켓 시나리오는 실행기가 예시 회원과 공고를 먼저 등록한 경우에만 선택한다.
const marketUI = process.env.WORKBRIDGE_MARKET_UI === '1';
const marketSpecs = '**/e2e/market/**/*.spec.ts';
const built = process.env.E2E_USE_BUILD === '1';

export default defineConfig({
  testDir: 'frontend/e2e',
  testMatch: marketUI ? marketSpecs : '**/*.spec.ts',
  testIgnore: marketUI ? [] : marketSpecs,
  workers: 1,
  timeout: 180000,
  expect: { timeout: 15000 },
  use: {
    baseURL: web,
    actionTimeout: 20000,
    screenshot: 'only-on-failure',
    channel: existsSync(chromium.executablePath()) ? undefined : 'chrome',
  },
  webServer: [
    {
      command: built ? 'npm run start -w backend' : 'npm exec --workspace backend -- tsx src/server.ts',
      url: api + '/api/v1/health',
      timeout: 60000,
      // 기존 환경 파일과 외부 서비스 설정을 비워 격리된 서버에서만 검증한다.
      env: {
        ...serverEnv,
        PORT: '4101',
        BETTER_AUTH_URL: api,
        FRONTEND_ORIGIN: web,
        NODE_ENV: 'test',
        DOTENV_CONFIG_PATH: resolve(process.env.WORKBRIDGE_TRADE_DIR!, '.env.disabled'),
        DATABASE_URL: databaseUrl,
        ALLOW_MOCK_PAYMENTS: 'true',
        AI_PROVIDER: 'disabled',
        S3_BUCKET: '',
        TOSS_CLIENT_KEY: '',
        TOSS_SECRET_KEY: '',
        GOOGLE_CLIENT_ID: '',
        GOOGLE_CLIENT_SECRET: '',
      },
    },
    {
      command: built
        ? 'npm run start -w frontend -- --port 3101'
        : 'npm exec -w frontend -- next dev --hostname localhost --port 3101',
      url: web,
      timeout: 90000,
      // Next.js는 테스트 API만 호출한다. DB 접속 정보와 세션 서명 키, 임시 저장소 위치를 넘기지 않는다.
      env: {
        ...serverEnv,
        DATABASE_URL: '',
        BETTER_AUTH_SECRET: '',
        WORKBRIDGE_TRADE_DIR: '',
        WORKBRIDGE_E2E: '1',
        NEXT_PUBLIC_API_URL: api,
        API_INTERNAL_URL: 'http://127.0.0.1:4101',
      },
    },
  ],
});
