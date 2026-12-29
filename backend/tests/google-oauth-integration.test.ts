/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * Google 인증에서 브라우저의 상태 쿠키, 콜백과 계정 생성의 관계를 실제 인증 모듈로 검사한다.
 */

import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { tradeDatabaseUrl } from './trade-database.js';

// 로컬 환경 파일의 외부 서비스 설정은 사용하지 않는다.
vi.mock('dotenv/config', () => ({}));

const origin = 'https://workbridge.hongsik.blog';
const callback = '/api/auth/callback/google';
const callbackURL = origin + '/onboarding?next=%2Fme%2Fprojects';
const errorCallbackURL = origin + '/sign-in?next=%2Fme%2Fprojects';
const subject = randomUUID();
const email = `google-${subject}@example.com`;
const clientId = randomUUID() + '.apps.googleusercontent.com';
const clientSecret = randomUUID();
const verificationIds: string[] = [];

/**
 * Google 토큰 교환과 공개 키 조회만 대체하고 호출 횟수를 기록한다.
 * 상태 값, 쿠키와 계정 생성은 Better Auth가 처리하므로 로그인한 브라우저의 검증 과정은 그대로 확인할 수 있다.
 */
function googleStub() {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const header = { alg: 'RS256', typ: 'JWT', kid: randomUUID() };
  const accessToken = randomUUID();
  const refreshToken = randomUUID();
  const code = randomUUID();
  let challenge = '';
  let exchanges = 0;

  /** 가상의 Google 계정 정보를 담은 서명 토큰을 만들어 앱이 실제 검증 절차를 거치게 한다. */
  function idToken() {
    const now = Math.floor(Date.now() / 1000);
    const claims = {
      iss: 'https://accounts.google.com',
      aud: clientId,
      iat: now,
      exp: now + 600,
      sub: subject,
      email,
      email_verified: true,
      name: '구글 테스트',
    };
    const body = [header, claims]
      .map((value) => Buffer.from(JSON.stringify(value)).toString('base64url'))
      .join('.');
    return body + '.' + sign('RSA-SHA256', Buffer.from(body), privateKey).toString('base64url');
  }

  /** 토큰 교환과 키 조회 요청에 미리 준비한 응답을 돌려주어 실제 Google 계정 없이 흐름을 재현한다. */
  const mockFetch: typeof fetch = async (input, init) => {
    const req = new Request(input, init);
    // 인증 모듈이 토큰 서명을 검사할 때 이 테스트가 발급한 공개 키를 찾을 수 있게 키 식별자(kid)를 맞춘다.
    if (req.url === 'https://www.googleapis.com/oauth2/v3/certs') {
      return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: header.kid }] });
    }
    if (req.url !== 'https://oauth2.googleapis.com/token' || req.method !== 'POST') {
      throw new Error('예상하지 못한 네트워크 요청을 차단했습니다.');
    }
    exchanges++;
    const params = new URLSearchParams(await req.text());
    // 로그인 시작 때 받은 challenge와 비밀 문자열(verifier)로 다시 계산한 값이 같아야 같은 로그인 흐름으로 인정한다.
    const verifier = params.get('code_verifier') ?? '';
    if (
      params.get('client_id') !== clientId ||
      params.get('client_secret') !== clientSecret ||
      params.get('redirect_uri') !== origin + callback ||
      params.get('grant_type') !== 'authorization_code' ||
      params.get('code') !== code ||
      !verifier ||
      createHash('sha256').update(verifier).digest('base64url') !== challenge
    ) {
      return Response.json({ error: 'invalid_grant' }, { status: 400 });
    }
    return Response.json({
      token_type: 'Bearer',
      access_token: accessToken,
      refresh_token: refreshToken,
      id_token: idToken(),
      expires_in: 3600,
      scope: 'email profile openid',
    });
  };
  vi.stubGlobal('fetch', mockFetch);
  return {
    code,
    accessToken,
    refreshToken,
    /** 로그인 시작 단계에서 얻은 검증 값을 보관해 이어지는 토큰 요청과 대조한다. */
    setChallenge(value: string) {
      challenge = value;
    },
    /** 인증 코드 교환 횟수를 돌려주어 거절된 요청이 외부 호출로 이어졌는지 확인한다. */
    count: () => exchanges,
  };
}

/** 응답에서 지정한 운영용 쿠키를 찾아 보안 속성을 검사하고 후속 요청에서 쓸 값을 반환한다. */
function secureCookie(response: request.Response, name: string) {
  const cookies: string | string[] = response.headers['set-cookie'] ?? [];
  const values: string[] = Array.isArray(cookies) ? cookies : [cookies];
  // 다른 세션 쿠키와 섞이지 않도록 보안 접두사까지 포함한 이름으로 대조한다.
  const value = values.find((cookie) => cookie.startsWith(`__Secure-workbridge.${name}=`));
  if (!value) throw new Error('필수 쿠키가 없습니다.');
  const [pair, ...options] = value.split('; ');
  // 대소문자 차이로 속성 검사 결과가 달라지지 않도록 표기를 통일한다.
  const flags = options.map((option) => option.toLowerCase());
  expect(flags).toEqual(expect.arrayContaining(['httponly', 'secure', 'samesite=lax', 'path=/']));
  expect(flags.some((flag) => flag.startsWith('domain='))).toBe(false);
  return pair;
}

describe.runIf(process.env.WORKBRIDGE_INTEGRATION === '1')('Google 로그인과 온보딩', () => {
  let app: typeof import('../src/app.js').app;
  let db: typeof import('../src/lib/prisma.js');
  let google: ReturnType<typeof googleStub>;

  beforeAll(async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('DATABASE_URL', tradeDatabaseUrl('app'));
    vi.stubEnv('BETTER_AUTH_URL', origin);
    vi.stubEnv('FRONTEND_ORIGIN', origin);
    vi.stubEnv('BETTER_AUTH_SECRET', randomUUID() + randomUUID());
    vi.stubEnv('GOOGLE_CLIENT_ID', clientId);
    vi.stubEnv('GOOGLE_CLIENT_SECRET', clientSecret);
    vi.stubEnv('ALLOW_MOCK_PAYMENTS', 'false');
    google = googleStub();
    ({ app } = await import('../src/app.js'));
    db = await import('../src/lib/prisma.js');
  }, 30_000);

  afterAll(async () => {
    try {
      await db?.prisma.verification.deleteMany({ where: { identifier: { in: verificationIds } } });
      await db?.prisma.user.deleteMany({ where: { email } });
    } finally {
      await db?.prisma.$disconnect();
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  /** 소셜 로그인 요청을 보내고 리디렉션 URL의 상태 값과 같은 브라우저에서 발급받은 쿠키를 함께 보관한다. */
  async function begin() {
    const response = await request(app)
      .post('/api/auth/sign-in/social')
      .redirects(0)
      .set('Origin', origin)
      .send({ provider: 'google', callbackURL, errorCallbackURL })
      .expect(200);
    const url = URL.parse(response.body.url);
    if (!url) throw new Error('Google 인증 URL이 없습니다.');
    const state = url.searchParams.get('state');
    if (!state) throw new Error('OAuth state가 없습니다.');
    verificationIds.push('auth-state:' + state);
    expect(response.body.redirect).toBe(true);
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('client_id') === clientId).toBe(true);
    expect(url.searchParams.get('redirect_uri')).toBe(origin + callback);
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    google.setChallenge(url.searchParams.get('code_challenge') ?? '');
    return { state, cookie: secureCookie(response, 'state') };
  }

  /** 상태 값만 보내고 쿠키는 생략해 다른 브라우저의 콜백으로 계정이 생성되지 않는지 확인한다. */
  async function expectMissingCookieRejected(state: string) {
    const calls = google.count();
    // 인증 오류에 로그인 식별 값(state)이 포함될 수 있어 요청 중에는 오류 출력을 잠시 끈다.
    // 거절 여부는 아래에서 복귀 주소와 토큰 교환 횟수로 확인하고, finally에서 출력을 복원한다.
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await request(app)
        .get(callback)
        .redirects(0)
        .query({ state, code: google.code })
        .expect(302);
      const target = new URL(result.headers.location);
      expect(target.origin + target.pathname).toBe(origin + '/sign-in');
      expect(target.searchParams.get('error')).toBe('state_mismatch');
      expect(google.count()).toBe(calls);
    } finally {
      log.mockRestore();
    }
  }

  it.each(['access_denied', 'temporarily_unavailable'])(
    '인증 중단 시 로그인 화면으로 복귀한다 · %s',
    async (error) => {
      const calls = google.count();
      const { state, cookie } = await begin();
      const response = await request(app)
        .get(callback)
        .redirects(0)
        .set('Cookie', cookie)
        .query({ state, error })
        .expect(302);
      const target = new URL(response.headers.location);
      expect(target.origin + target.pathname).toBe(origin + '/sign-in');
      expect(target.searchParams.get('next')).toBe('/me/projects');
      expect(target.searchParams.get('error')).toBe(error);
      expect(google.count()).toBe(calls);
      expect((response.headers['set-cookie'] ?? []).toString().includes('.session_token=')).toBe(false);
      await request(app).get('/api/v1/me').set('Cookie', cookie).expect(401);
    },
  );

  it('state 쿠키가 없는 요청은 거절하고 원래 브라우저의 콜백에만 계정과 세션을 만든다', async () => {
    const { state, cookie } = await begin();
    await expectMissingCookieRejected(state);
    const response = await request(app)
      .get(callback)
      .redirects(0)
      .set('Cookie', cookie)
      .query({ state, code: google.code })
      .expect(302);
    expect(response.headers.location === callbackURL).toBe(true);
    const session = secureCookie(response, 'session_token');
    const me = await request(app).get('/api/v1/me').set('Cookie', session).expect(200);
    expect(me.body.email === email && me.body.profile === null).toBe(true);
    const account = await db.prisma.account.findFirstOrThrow({
      where: { userId: me.body.id, providerId: 'google', accountId: subject },
      select: { accessToken: true, refreshToken: true },
    });
    expect(Boolean(account.accessToken && account.accessToken !== google.accessToken)).toBe(true);
    expect(Boolean(account.refreshToken && account.refreshToken !== google.refreshToken)).toBe(true);
    await request(app)
      .post('/api/v1/me/profile')
      .set('Origin', origin)
      .set('Cookie', session)
      .send({ role: 'CLIENT' })
      .expect(201);
    const updated = await request(app).get('/api/v1/me').set('Cookie', session).expect(200);
    expect(updated.body.profile.role).toBe('CLIENT');
    await db.prisma.session.updateMany({
      where: { userId: me.body.id },
      data: { expiresAt: new Date(Date.now() + 60_000) },
    });
    const refreshed = await request(app).get('/api/v1/me').set('Cookie', session).expect(200);
    secureCookie(refreshed, 'session_token');
  });
});
