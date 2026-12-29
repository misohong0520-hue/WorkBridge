/*
 * middleware는 개별 기능에 들어가기 전의 검사와 요청 처리 후의 오류 응답을 공통으로 맡는다.
 * 브라우저가 보낸 세션에서 로그인 사용자를 찾고 기능별 요청 처리기가 사용할 req.user를 구성한다.
 */

import { fromNodeHeaders } from 'better-auth/node';
import type { RequestHandler } from 'express';

import type { Role } from '../generated/prisma/client.js';
import { auth } from '../lib/auth.js';
import { prisma } from '../lib/prisma.js';
import { isRestricted } from './admin.middleware.js';
import { AppError } from './error.middleware.js';
type Actor = { id: string; name: string; email: string; image: string | null; role: Role | null };
// TypeScript가 req.user의 필드를 알도록 타입을 확장한다. 실제 사용자 정보는 아래에서 세션 확인에 성공한 경우에만 채운다.
declare global {
  namespace Express {
    interface Request {
      user: Actor;
    }
  }
}

/** 필수 경로에서는 세션이 없으면 거절하고, 공개 경로에서는 비회원도 통과시킨다. 로그인된 사용자는 이용 제한을 확인한다. */
function sessionMiddleware(required: boolean): RequestHandler {
  // 경로마다 required 값을 미리 정한다. 반환한 함수가 요청을 받을 때 쿠키를 확인하고, next()로 다음 처리기를 호출한다.
  return async (req, res, next) => {
    const { response: session, headers } = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
      returnHeaders: true,
    });
    // 세션 연장·폐기 시 Better Auth의 개별 쿠키 헤더를 브라우저에 전달한다.
    for (const cookie of headers.getSetCookie()) res.append('Set-Cookie', cookie);
    if (!session) {
      if (required) throw new AppError(401, '로그인 후 이용해 주세요.', 'UNAUTHORIZED');
      return next();
    }
    const { id, name, email, image } = session.user;
    if (await isRestricted(id)) throw new AppError(403, '이용이 제한된 계정입니다.', 'RESTRICTED');
    // 로그인 직후에는 프로필이 아직 없을 수 있다. 이때 로그인한 사용자 ID는 유지하고 활동 역할만 null로 둔다.
    const profile = await prisma.profile.findUnique({ where: { userId: id }, select: { role: true } });
    req.user = { id, name, email, image: image ?? null, role: profile?.role ?? null };
    next();
  };
}
export const requireAuth = sessionMiddleware(true);
export const optionalAuth = sessionMiddleware(false);
