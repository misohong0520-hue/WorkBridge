/*
 * config는 프로세스가 받은 설정을 검사하고 이 환경에서 쓸 수 있는 기능을 결정한다.
 * 설정을 기능별로 판정한다. 상태 확인 API와 실제 요청 처리 코드가 같은 활성화 기준을 사용한다.
 */

import { z } from 'zod';

import type { env } from './env.js';

export const tossClientKeySchema = z.string().regex(/^test_ck_[a-zA-Z0-9_-]+$/);
export const tossSecretKeySchema = z.string().regex(/^test_sk_[a-zA-Z0-9_-]+$/);
export const aiProviderSchema = z.enum(['codex', 'codex-private', 'disabled']);

type AIConfig = Pick<typeof env, 'NODE_ENV' | 'AI_PROVIDER'> &
  Partial<Pick<typeof env, 'FRONTEND_ORIGIN' | 'BETTER_AUTH_URL'>>;

/** 주소를 해석한 뒤 로컬 개발용으로 허용한 호스트인지 판별한다. 잘못된 문자열은 거부한다. */
function isLocalUrl(value?: string) {
  if (!value || !URL.canParse(value)) return false;
  const url = new URL(value);
  return (
    ['http:', 'https:'].includes(url.protocol) &&
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  );
}

/** 실행 환경과 연결 설정이 제공자 조건에 맞는지 확인하고, 허용되지 않는 조합은 분석을 비활성화한다. */
export function resolveAIProvider(config: AIConfig): z.infer<typeof aiProviderSchema> {
  const provider = config.AI_PROVIDER;
  // 비공개 실행기는 운영 환경에서만 연결한다. 개인 PC의 CLI는 두 주소가 모두 로컬인 개발 환경에서만 허용한다.
  if (provider === 'codex-private') {
    return config.NODE_ENV === 'production' ? provider : 'disabled';
  }
  if (provider === 'codex') {
    const local =
      config.NODE_ENV === 'development' &&
      isLocalUrl(config.FRONTEND_ORIGIN) &&
      isLocalUrl(config.BETTER_AUTH_URL);
    return local ? 'codex' : 'disabled';
  }
  // 명시적으로 허용된 실행기가 없으면 사용자가 직접 예산을 입력한다.
  return 'disabled';
}

export const healthSchema = z
  .object({
    status: z.literal('ok'),
    googleEnabled: z.boolean(),
    aiProvider: aiProviderSchema,
    aiEnabled: z.boolean(),
    estimateEnabled: z.boolean(),
    s3Enabled: z.boolean(),
    uploadEnabled: z.boolean(),
    tossEnabled: z.boolean(),
    mockPaymentsEnabled: z.boolean(),
    tossClientKey: tossClientKeySchema.optional(),
  })
  .meta({ id: 'Health' });

type PaymentConfig = Pick<
  typeof env,
  'NODE_ENV' | 'TOSS_SECRET_KEY' | 'TOSS_CLIENT_KEY' | 'ALLOW_MOCK_PAYMENTS'
>;

/** 토스 키가 하나라도 있으면 두 값이 모두 테스트 키여야 한다. 키가 없을 때만 비운영 환경의 모의 결제를 검토한다. */
export function resolvePaymentProvider(config: PaymentConfig) {
  const { TOSS_CLIENT_KEY, TOSS_SECRET_KEY } = config;
  if (TOSS_CLIENT_KEY || TOSS_SECRET_KEY) {
    const validPair =
      tossClientKeySchema.safeParse(TOSS_CLIENT_KEY).success &&
      tossSecretKeySchema.safeParse(TOSS_SECRET_KEY).success;
    return validPair ? 'TOSS' : null;
  }
  return config.NODE_ENV !== 'production' && config.ALLOW_MOCK_PAYMENTS ? 'MOCK' : null;
}

type Features = AIConfig & PaymentConfig & Pick<typeof env, 'S3_BUCKET'>;

/**
 * 화면에서 표시할 기능을 설정값으로 판단한다. 외부 서비스의 접속 성공까지 확인하는 단계는 아니다.
 * 결제창을 여는 데 필요한 토스 공개 키만 응답에 포함하고, 승인용 비밀 키는 서버에서만 사용한다.
 */
export function getFeatures(config: Features) {
  const local = config.NODE_ENV !== 'production';
  const aiProvider = resolveAIProvider(config);
  const s3Enabled = Boolean(config.S3_BUCKET);
  const paymentProvider = resolvePaymentProvider(config);
  return {
    aiProvider,
    // 기존 클라이언트가 읽는 두 상태값을 유지한다. 견적을 받을 수 있는 경우는 Codex가 설정된 때뿐이다.
    aiEnabled: aiProvider !== 'disabled',
    estimateEnabled: aiProvider !== 'disabled',
    s3Enabled,
    uploadEnabled: s3Enabled || local,
    tossEnabled: paymentProvider === 'TOSS',
    mockPaymentsEnabled: paymentProvider === 'MOCK',
    ...(paymentProvider === 'TOSS' ? { tossClientKey: config.TOSS_CLIENT_KEY } : {}),
  };
}
