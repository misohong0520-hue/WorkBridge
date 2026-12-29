/*
 * middleware는 개별 기능에 들어가기 전의 검사와 요청 처리 후의 오류 응답을 공통으로 맡는다.
 * 관리자 권한과 회원 이용 제한을 확인한다. 로그인 여부는 auth.middleware에서 먼저 검사한다.
 */

import type { RequestHandler } from 'express';

import type { AdminPermission, Prisma } from '../generated/prisma/client.js';
import { withActor } from '../lib/prisma.js';
import { AppError } from './error.middleware.js';

/** 해당 사용자 권한으로 이용 제한 기록의 존재 여부를 확인한다. */
export function isRestricted(userId: string) {
  return withActor(userId, async (tx) =>
    Boolean(await tx.memberRestriction.findUnique({ where: { userId } })),
  );
}

/** 회수된 권한과 기한이 지난 권한을 제외하고 이름만 돌려준다. 만료 시각이 비어 있으면 기한 제한이 없다. */
export async function permissionsFor(tx: Prisma.TransactionClient, userId: string) {
  const grants = await tx.adminGrant.findMany({
    where: { userId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
    select: { permission: true },
  });
  return grants.map((grant) => grant.permission);
}

/** 요청마다 현재 권한을 다시 조회해 지정한 권한 중 하나 이상이 있는 사용자만 다음 처리기로 보낸다. */
export function requireAdmin(...permissions: AdminPermission[]): RequestHandler {
  // 라우터가 등록될 때 필요한 권한 목록을 기억해 둔다. 아래 함수는 실제 요청마다 실행되므로 도중에 회수된 권한도 반영된다.
  return async (req, _res, next) => {
    const active = await withActor(req.user.id, (tx) => permissionsFor(tx, req.user.id));
    if (!permissions.some((permission) => active.includes(permission)))
      throw new AppError(403, '이 작업을 처리할 관리 권한이 없습니다.', 'FORBIDDEN');
    next();
  };
}
