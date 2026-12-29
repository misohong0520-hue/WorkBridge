/*
 * modules/moderation은 신고와 회원 관리 작업의 접근 범위를 구분한다.
 * 이 파일은 라우터를 통과한 뒤 실제 조회·변경을 시작할 때도 관리 권한이 유효한지 확인한다.
 */

import type { Prisma } from '../../generated/prisma/client.js';
import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';

/** 세션의 회원 번호를 DB에 전달하고 관리 권한이 만료·회수됐거나 이용이 제한됐다면 작업 전에 중단한다. */
export function withModerator<T>(
  actorId: string,
  permission: 'REPORTS' | 'MEMBERS',
  run: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return withActor(actorId, async (tx) => {
    // 회원 이름은 다른 기능에서도 읽을 수 있다. 관리 목록과 내부 사유는 관리 권한을 별도로 확인한 후에만 읽는다.
    const [access] = await tx.$queryRaw<{ allowed: boolean }[]>`
      SELECT public.wb_has_permission(${permission}::public."AdminPermission")
        AND NOT EXISTS (SELECT FROM public.member_restrictions WHERE user_id = ${actorId}) AS allowed
    `;
    if (!access?.allowed) throw new AppError(403, '이 작업을 처리할 관리 권한이 없습니다.', 'FORBIDDEN');
    return run(tx);
  });
}

/** 담당자 본인이 신고했거나 신고 대상이 된 사건을 목록, 처리, 내부 이력에서 모두 제외한다. */
export function reviewableBy(actorId: string) {
  return { reporterId: { not: actorId }, targetId: { not: actorId } };
}

/** 담당자 본인에 대한 이용 제한 변경과 내부 처리 사유 조회를 모두 막는다. */
export function requireOtherMember(actorId: string, targetId: string) {
  if (actorId === targetId) throw new AppError(403, '본인에게는 적용할 수 없습니다.', 'FORBIDDEN');
}
