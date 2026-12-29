/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 서버의 DB와 웹 주소, Codex 실행 방식, 파일 저장·결제 설정과 잘못된 입력을 검사한다.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  aiProviderSchema,
  getFeatures,
  healthSchema,
  tossClientKeySchema,
  tossSecretKeySchema,
} from '../src/config/features.js';

const production = { NODE_ENV: 'production', ALLOW_MOCK_PAYMENTS: false } as const;

// 환경변수 검사를 위해 서버 모듈을 불러와도 개발자의 .env 파일은 읽지 않는다.
vi.mock('dotenv/config', () => ({}));

describe('서버 시작 전 설정 검사', () => {
  // 필수값은 가짜 로컬 설정으로 채우고 각 검사에서 확인할 항목만 바꾼다.
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('DATABASE_URL', 'postgresql://localhost/workbridge_test');
    vi.stubEnv('BETTER_AUTH_SECRET', 'x'.repeat(32));
    vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:4000');
    vi.stubEnv('FRONTEND_ORIGIN', 'http://localhost:3000');
  });

  // 설정 모듈은 처음 읽은 값을 보관하므로 환경변수와 캐시를 함께 복구한다.
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('브라우저가 보내는 출처와 일치하도록 끝 슬래시와 기본 포트를 정리한다', async () => {
    vi.stubEnv('FRONTEND_ORIGIN', 'https://WORKBRIDGE.example:443/');
    vi.stubEnv('BETTER_AUTH_URL', 'https://workbridge.example/api/auth');
    const { env } = await import('../src/config/env.js');
    expect(env.FRONTEND_ORIGIN).toBe('https://workbridge.example');
    expect(env.BETTER_AUTH_URL).toBe('https://workbridge.example');
  });

  it('앱이 마켓 DB의 소유자 계정으로 시작하는 것을 거부한다', async () => {
    vi.stubEnv('DATABASE_URL', 'postgresql://workbridge_owner@localhost/workbridge_test');
    await expect(import('../src/config/env.js')).rejects.toThrow(
      /^환경변수를 확인하세요\. DATABASE_URL$/,
    );
  });

  it('DB 종류나 웹 주소가 잘못되면 사용자 정보와 경로를 노출하지 않고 설정 이름만 표시한다', async () => {
    vi.stubEnv('DATABASE_URL', 'https://private.invalid/db');
    vi.stubEnv('BETTER_AUTH_URL', 'file:///private');
    vi.stubEnv('FRONTEND_ORIGIN', 'https://user:private@workbridge.example/path');
    await expect(import('../src/config/env.js')).rejects.toThrow(
      /^환경변수를 확인하세요\. DATABASE_URL, BETTER_AUTH_URL, FRONTEND_ORIGIN$/,
    );
  });

  it('잘못된 견적 설정과 결제 키, S3 주소가 있으면 시작을 막고 항목 이름만 표시한다', async () => {
    vi.stubEnv('AI_PROVIDER', 'unsupported');
    vi.stubEnv('TOSS_SECRET_KEY', 'live_sk_invalid');
    vi.stubEnv('S3_BUCKET', 's3://example/portfolio');
    await expect(import('../src/config/env.js')).rejects.toThrow(
      /^환경변수를 확인하세요\. AI_PROVIDER, TOSS_SECRET_KEY, S3_BUCKET$/,
    );
  });
});

// 허용 목록 전체를 비교해 다른 실행 방식이 추가되면 설정과 상태 응답을 함께 검토하도록 한다.
it('두 가지 Codex 실행 방식과 비활성 설정만 허용한다', () => {
  expect(aiProviderSchema.options.toSorted()).toEqual(['codex', 'codex-private', 'disabled']);
  expect(healthSchema.shape.aiProvider.safeParse('unsupported').success).toBe(false);
});

it('운영에서만 비공개 Codex 실행기에 연결한다', () => {
  const config = { ...production, AI_PROVIDER: 'codex-private' } as const;
  expect(getFeatures(config)).toMatchObject({
    aiProvider: 'codex-private',
    aiEnabled: true,
    estimateEnabled: true,
  });
  for (const NODE_ENV of ['development', 'test'] as const) {
    expect(getFeatures({ ...config, NODE_ENV }).aiProvider).toBe('disabled');
  }
});

it('운영에서 외부 연동값이 없으면 대체 기능까지 비활성화한다', () => {
  expect(getFeatures(production)).toEqual({
    aiProvider: 'disabled',
    aiEnabled: false,
    estimateEnabled: false,
    s3Enabled: false,
    uploadEnabled: false,
    tossEnabled: false,
    mockPaymentsEnabled: false,
  });
});

it('개발 환경에서 견적 설정이 없으면 분석은 끄고 로컬 파일과 명시한 모의 결제는 유지한다', () => {
  expect(getFeatures({ NODE_ENV: 'development', ALLOW_MOCK_PAYMENTS: true })).toMatchObject({
    aiProvider: 'disabled',
    aiEnabled: false,
    estimateEnabled: false,
    uploadEnabled: true,
    mockPaymentsEnabled: true,
    tossEnabled: false,
  });
});

it('운영에서 토스 키 쌍을 갖췄을 때만 공개 테스트 키를 노출한다', () => {
  const config = { ...production, TOSS_SECRET_KEY: 'test_sk_dummy' };
  expect(getFeatures(config).tossEnabled).toBe(false);
  const features = getFeatures({
    ...config,
    TOSS_CLIENT_KEY: 'test_ck_dummy',
    AI_PROVIDER: 'codex-private',
    S3_BUCKET: 'dummy',
  });
  // 브라우저가 받을 수 있는 값 전체를 대조한다. 서버 비밀값이 새 필드로 섞여 나와도 검사가 실패해야 한다.
  expect(features).toEqual({
    aiProvider: 'codex-private',
    aiEnabled: true,
    estimateEnabled: true,
    s3Enabled: true,
    uploadEnabled: true,
    tossEnabled: true,
    mockPaymentsEnabled: false,
    tossClientKey: 'test_ck_dummy',
  });
  const health = { status: 'ok', googleEnabled: false, ...features };
  expect(healthSchema.parse(health)).toEqual(health);
});

const codex = {
  ...production,
  AI_PROVIDER: 'codex',
  NODE_ENV: 'development',
  FRONTEND_ORIGIN: 'http://localhost:3000',
  BETTER_AUTH_URL: 'http://127.0.0.1:4000',
} as const;

it('개발 환경에서 웹과 인증 주소가 모두 로컬이면 Codex를 실행할 수 있다', () => {
  expect(getFeatures(codex)).toMatchObject({
    aiProvider: 'codex',
    aiEnabled: true,
    estimateEnabled: true,
  });
});

it('주소나 실행 환경이 맞지 않거나 분석을 꺼 두면 두 견적 상태가 모두 비활성이다', () => {
  for (const options of [
    { ...codex, NODE_ENV: 'production' as const },
    { ...codex, NODE_ENV: 'test' as const },
    { ...codex, FRONTEND_ORIGIN: 'https://localhost.example.com' },
    { ...codex, BETTER_AUTH_URL: 'https://example.com' },
    { ...codex, FRONTEND_ORIGIN: undefined },
    { ...codex, BETTER_AUTH_URL: undefined },
    { ...codex, AI_PROVIDER: 'disabled' as const },
    { ...production, AI_PROVIDER: 'disabled' as const },
    { ...production, NODE_ENV: 'test' as const },
  ]) {
    expect(getFeatures(options)).toMatchObject({
      aiProvider: 'disabled',
      aiEnabled: false,
      estimateEnabled: false,
    });
  }
});

it.each(['live_ck_dummy', 'test_sk_dummy', 'test_gck_dummy', 'test_ck_', 'test_ck_bad key'])(
  '허용하지 않는 공개키 형식을 거른다 (%s)',
  (key) => {
    expect(tossClientKeySchema.safeParse(key).success).toBe(false);
    const features = getFeatures({
      ...production,
      TOSS_CLIENT_KEY: key,
      TOSS_SECRET_KEY: 'test_sk_dummy',
    });
    expect(features).not.toHaveProperty('tossClientKey');
    expect(features.tossEnabled).toBe(false);
  },
);

it.each(['live_sk_dummy', 'test_ck_dummy', 'test_gsk_dummy', 'test_sk_', 'test_sk_bad key'])(
  '유효하지 않은 시크릿 키는 테스트 결제에 사용할 수 없다 (%s)',
  (key) => {
    expect(tossSecretKeySchema.safeParse(key).success).toBe(false);
    const features = getFeatures({
      ...production,
      TOSS_CLIENT_KEY: 'test_ck_dummy',
      TOSS_SECRET_KEY: key,
    });
    expect(features).not.toHaveProperty('tossClientKey');
    expect(features.tossEnabled).toBe(false);
  },
);

it('개발 환경에서도 키 하나만 설정하면 모의 결제와 토스 결제 모두 비활성화한다', () => {
  const local = { NODE_ENV: 'development', ALLOW_MOCK_PAYMENTS: true } as const;
  const client = { TOSS_CLIENT_KEY: 'test_ck_dummy' };
  const secret = { TOSS_SECRET_KEY: 'test_sk_dummy' };
  for (const config of [client, secret]) {
    const features = getFeatures({ ...local, ...config });
    expect(features).toMatchObject({ tossEnabled: false, mockPaymentsEnabled: false });
    expect(features).not.toHaveProperty('tossClientKey');
  }
  expect(getFeatures({ ...local, ...client, ...secret })).toMatchObject({
    tossEnabled: true,
    mockPaymentsEnabled: false,
    tossClientKey: client.TOSS_CLIENT_KEY,
  });
});
