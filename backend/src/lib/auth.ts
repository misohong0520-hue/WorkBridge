/*
 * backend/src/lib는 여러 기능에서 함께 쓰는 인증과 DB 연결을 관리한다.
 * Better Auth를 Prisma에 연결하고 이메일과 Google 로그인, 세션 쿠키와 로그아웃 후 처리를 설정한다.
 */

import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';

import { env } from '../config/env.js';
import { isRestricted } from '../middleware/admin.middleware.js';
import { prisma } from './prisma.js';
// 상태 확인 API에서는 이 값으로 Google 로그인 설정 여부를 알린다. 로그인 요청을 처리할 제공자도 아래에서 같은 조건으로 등록한다.
export const googleEnabled = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
export const auth = betterAuth({
  appName: 'WorkBridge',
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [env.FRONTEND_ORIGIN],
  onAPIError: { errorURL: env.FRONTEND_ORIGIN + '/sign-in' },
  // 같은 이메일로 가입해도 서로 다른 로그인 수단이 자동으로 연결되지 않게 한다. 저장하는 OAuth 토큰은 암호화한다.
  account: { encryptOAuthTokens: true, accountLinking: { enabled: false } },
  database: prismaAdapter(prisma, { provider: 'postgresql' }),
  emailAndPassword: { enabled: true, minPasswordLength: 8, maxPasswordLength: 128 },
  socialProviders:
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET,
            includeGrantedScopes: false,
            accessType: 'online',
          },
        }
      : {},
  advanced: {
    // 한 도메인의 다른 서비스와 쿠키 이름이 겹치지 않도록 접두사를 붙인다. 운영 쿠키는 HTTPS로만 전송한다.
    cookiePrefix: 'workbridge',
    useSecureCookies: env.NODE_ENV === 'production',
  },
  databaseHooks: {
    session: {
      create: {
        /** 로그인 정보를 확인했어도 이용 제한 계정에는 새 세션이 발급되지 않도록 생성 전에 중단한다. */
        async before(session) {
          if (await isRestricted(session.userId)) return false;
        },
      },
      delete: {
        /** 삭제된 세션의 소켓을 끊는다. 인증 모듈과 실시간 모듈의 초기화가 맞물리지 않게 이때 불러온다. */
        async after(session) {
          const { disconnectSession } = await import('../realtime/socket.js');
          disconnectSession(session.id);
        },
      },
    },
  },
});
