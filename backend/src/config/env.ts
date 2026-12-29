/*
 * config는 프로세스가 받은 설정을 검사하고 이 환경에서 쓸 수 있는 기능을 결정한다.
 * 서버 환경 변수를 정해진 타입으로 변환한다. 필수값이나 운영 조건이 잘못되면 시작 단계에서 중단한다.
 */

import 'dotenv/config';

import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { parseEnv } from 'node:util';

import { z } from 'zod';

import { aiProviderSchema, tossClientKeySchema, tossSecretKeySchema } from './features.js';
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.url(),
  // 환경 변수는 문자열로 들어온다. 숫자로 변환한 뒤 포트로 쓸 수 있는 정수인지 확인한다.
  PORT: z.coerce.number().int().positive().max(65535).default(4000),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url(),
  FRONTEND_ORIGIN: z.url(),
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
