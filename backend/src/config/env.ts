/*
 * config는 프로세스가 받은 설정을 검사하고 이 환경에서 쓸 수 있는 기능을 결정한다.
 * PostgreSQL과 웹 주소 등 서버 설정을 검사한다. 출처는 브라우저와 같은 형태로 바꾸고 오류에는 항목 이름만 표시한다.
 */

import 'dotenv/config';

import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { parseEnv } from 'node:util';

import { z } from 'zod';

import { databaseTarget } from './database.js';
import { aiProviderSchema, tossClientKeySchema, tossSecretKeySchema } from './features.js';

/** 브라우저가 보내는 출처에는 끝 슬래시와 기본 포트가 없다. 인증 주소는 서버에 등록한 /api/auth 경로도 허용한다. */
function webOrigin(allowAuthPath = false) {
  return z
    .url({ protocol: /^https?$/ })
    .transform((value) => new URL(value))
    .refine((url) => {
      // 경로, 사용자 정보나 쿼리를 잘라내고 다른 주소를 허용하는 일을 막는다.
      if (url.href === url.origin + '/') return true;
      return allowAuthPath && [url.origin + '/api/auth', url.origin + '/api/auth/'].includes(url.href);
    })
    .transform((url) => url.origin);
}

/** 개발용 DB 시작 단계를 거치지 않고 API를 직접 실행해도 마켓 소유자 계정은 앱 연결로 쓰지 않는다. */
function isAppDatabase(value: string) {
  const target = databaseTarget(value);
  return target !== undefined && target.user !== 'workbridge_owner';
}

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().trim().refine(isAppDatabase),
  // 환경 변수는 문자열로 들어온다. 숫자로 변환한 뒤 포트로 쓸 수 있는 정수인지 확인한다.
  PORT: z.coerce.number().int().positive().max(65535).default(4000),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: webOrigin(true),
  FRONTEND_ORIGIN: webOrigin(),
  GOOGLE_CLIENT_ID: z.string().trim().optional(),
  GOOGLE_CLIENT_SECRET: z.string().trim().optional(),
  AI_PROVIDER: aiProviderSchema.optional(),
  CODEX_BIN: z.string().trim().refine(isAbsolute).optional(),
  // 설정 파일에 값 없이 키 이름만 남아 있으면 빈 문자열이 들어온다. 토스 키와 S3 버킷은 이때 미설정으로 취급한다.
  TOSS_CLIENT_KEY: z.preprocess(
    (value) => (value === '' ? undefined : value),
    tossClientKeySchema.optional(),
  ),
  TOSS_SECRET_KEY: z.preprocess(
    (value) => (value === '' ? undefined : value),
    tossSecretKeySchema.optional(),
  ),
  // 문자열 'false'도 조건문에서는 참으로 취급되므로 허용된 두 문자열 중 'true'만 참으로 바꾼다.
  ALLOW_MOCK_PAYMENTS: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  AWS_REGION: z.string().default('ap-northeast-2'),
  S3_BUCKET: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z
      .string()
      .trim()
      .regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/)
      .optional(),
  ),
});

/** 개발 환경에 지정한 파일에서 Google 로그인 설정 두 개만 읽는다. 파일이 없으면 기존 환경 변수를 유지한다. */
function localGoogle() {
  const file = process.env.WORKBRIDGE_DEV_GOOGLE_FILE;
  if (!file || (process.env.NODE_ENV ?? 'development') !== 'development' || !existsSync(file)) return {};
  const config = parseEnv(readFileSync(file, 'utf8'));
  return {
    GOOGLE_CLIENT_ID: config.GOOGLE_CLIENT_ID?.trim(),
    GOOGLE_CLIENT_SECRET: config.GOOGLE_CLIENT_SECRET?.trim(),
  };
}
// 원본 설정값이 로그에 남지 않도록 검증에 실패한 항목의 이름만 알린다.
// 오른쪽 값을 나중에 펼치므로 개발용 파일이 있을 때는 그 파일의 Google 설정이 우선한다.
const parsed = schema.safeParse({ ...process.env, ...localGoogle() });
if (!parsed.success)
  throw Error('환경변수를 확인하세요. ' + parsed.error.issues.map((i) => i.path.join('.')).join(', '));
export const env = parsed.data;
if (
  env.NODE_ENV === 'production' &&
  (env.ALLOW_MOCK_PAYMENTS ||
    !env.BETTER_AUTH_URL.startsWith('https://') ||
    !env.FRONTEND_ORIGIN.startsWith('https://'))
)
  throw Error('운영 환경은 HTTPS와 모의 결제 비활성화가 필요합니다.');
