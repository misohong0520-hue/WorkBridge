/*
 * backend/src는 HTTP 요청, 실시간 통신과 별도 실행기를 각각의 서비스에 연결한다.
 * Express 앱에서 인증 요청을 먼저 분리하고 업무 요청의 출처와 본문, DB 상태, 기능별 경로와 오류 처리를 연결한다.
 */

import { toNodeHandler } from 'better-auth/node';
import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';

import { env } from './config/env.js';
import { getFeatures } from './config/features.js';
import { auth, googleEnabled } from './lib/auth.js';
import { prisma } from './lib/prisma.js';
import { AppError, errorHandler } from './middleware/error.middleware.js';
import { metricsRouter } from './modules/admin-metrics/metrics.route.js';
import { commerceRouter } from './modules/contracts/contract.route.js';
import { invitationRouter } from './modules/direct-invitations/invitation.route.js';
import { estimateRouter } from './modules/estimates/estimate.route.js';
import { practiceRouter } from './modules/practice-trades/practice.route.js';
import { profileRouter } from './modules/profile/profile.route.js';
import { marketRouter } from './modules/projects/project.route.js';
import { openapiDocument } from './openapi/index.js';

export const app = express();
// 이 서버 앞에서 브라우저 요청을 전달하는 로컬 프록시를 신뢰한다. 접속 IP는 아래 요청 횟수 제한에도 쓰인다.
app.set('trust proxy', 'loopback');
app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
app.use(cors({ origin: env.FRONTEND_ORIGIN, credentials: true }));
app.use(
  pinoHttp({
    quietReqLogger: true,
    quietResLogger: true,
    autoLogging: env.NODE_ENV === 'production',
    serializers: {
      /** 로그에는 요청을 구분할 ID와 HTTP 메서드만 남겨 주소나 본문에 담긴 정보를 제외한다. */
      req: (r) => ({ id: r.id, method: r.method }),
      /** 응답 본문을 기록하지 않고 성공과 실패를 구분할 상태 코드만 남긴다. */
      res: (r) => ({ status: r.statusCode }),
    },
  }),
);
// 로그인 상태에 따라 응답이 달라지므로 이전 응답을 브라우저나 중간 서버에서 재사용하지 않는다.
app.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
// 개발 중에는 같은 API 명세를 JSON 파일과 사람이 읽을 수 있는 화면으로 제공한다. 문서에서 직접 요청을 보내는 버튼은 끈다.
if (env.NODE_ENV === 'development') {
  app.get('/api/openapi.json', (_req, res) => res.json(openapiDocument));
  app.use(
    '/api/docs',
    swaggerUi.serve,
    swaggerUi.setup(openapiDocument, { swaggerOptions: { supportedSubmitMethods: [] } }),
  );
}
// 인증 요청의 본문은 Better Auth가 직접 읽도록 일반 API의 JSON 처리보다 먼저 연결한다.
app.all('/api/auth/*splat', toNodeHandler(auth));
// 허용되지 않은 변경 요청은 본문 형식과 관계없이 거절하도록 JSON을 읽기 전에 출처를 확인한다.
app.use('/api/v1', (req, _res, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const origin = req.get('origin');
    // 브라우저는 로그인 쿠키를 자동으로 보낼 수 있다. 쿠키가 붙은 변경 요청은 어느 화면에서 왔는지 알 수 없어도 거부한다.
    if (
      (origin && origin !== env.FRONTEND_ORIGIN) ||
      req.get('sec-fetch-site') === 'cross-site' ||
      (!origin && req.get('cookie'))
    ) {
      throw new AppError(403, '허용되지 않은 요청 출처입니다.', 'ORIGIN');
    }
  }
  next();
});
app.use('/api/v1', express.json({ limit: '1mb' }));
// DB가 실제 쿼리에 응답해야 서비스 상태와 로그인, 견적, 결제 등의 사용 가능 여부를 반환한다.
app.get('/api/v1/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    // 접속 정보가 포함될 수 있는 오류 원문은 보내지 않고, DB 점검 실패만 일시적인 서비스 중단으로 구분한다.
    throw new AppError(
      503,
      '데이터베이스 상태를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.',
      'DATABASE_UNAVAILABLE',
    );
  }
  res.json({ status: 'ok', googleEnabled, ...getFeatures(env) });
});
// 파일 전송 경로는 라우터에 도착하기 전에 분당 요청 횟수를 확인한다. 포트폴리오와 프로필 사진은 따로 센다.
app.use('/api/v1/me/portfolio', rateLimit({ limit: 15, windowMs: 60_000 }));
app.use('/api/v1/me/avatar', rateLimit({ limit: 10, windowMs: 60_000 }));
// 실제 처리 순서를 따라가려면 요청 주소와 일치하는 modules 안의 라우터에서 시작한다.
app.use('/api/v1/practice', practiceRouter);
app.use('/api/v1', invitationRouter, metricsRouter);
app.use('/api/v1', profileRouter, marketRouter, estimateRouter, commerceRouter);
// 어느 경로도 응답하지 않으면 404를 만든다. next에 오류를 넘기면 Express가 아래 오류 처리기로 이동한다.
app.use((_req, _res, next) => next(new AppError(404, '경로를 찾을 수 없습니다.', 'NOT_FOUND')));
app.use(errorHandler);
