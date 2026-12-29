/*
 * modules/moderation은 신고와 회원 관리를 담당한다.
 * 이 파일은 담당자의 이용 제한·해제와 사유를 저장한 뒤 폐기한 세션의 실시간 연결을 종료한다.
 */

import type { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../middleware/error.middleware.js';
import { disconnectSession } from '../../realtime/socket.js';
import { requireOtherMember, withModerator } from './moderation.access.js';
import type { Restriction } from './moderation.schema.js';

/** 같은 회원에 대한 조치를 차례대로 처리한다. 없는 회원은 404, 이미 같은 상태면 409로 중단한다. */
async function checkRestriction(tx: Prisma.TransactionClient, targetId: string, restricted: boolean) {
  // 이용 중인 회원은 제한 행이 없다. 항상 존재하는 회원 행을 먼저 잠근 다음 최신 제한 상태를 확인한다.
  const [member] = await tx.$queryRaw<
    { id: string }[]
  >`SELECT id FROM public.users WHERE id = ${targetId} FOR UPDATE`;
  if (!member) throw new AppError(404, '회원을 찾을 수 없습니다.', 'NOT_FOUND');
  const current = await tx.memberRestriction.findUnique({ where: { userId: targetId } });
  if (Boolean(current) === restricted) {
    throw new AppError(
      409,
      '이미 같은 이용 상태입니다. 회원 목록을 다시 확인해 주세요.',
      'RESTRICTION_CONFLICT',
    );
  }
}

/** 대상 회원의 제한 여부와 감사 사유를 함께 바꾼다. 저장에 실패하면 세션과 연결을 유지한다. */
export async function changeRestriction(actorId: string, targetId: string, input: Restriction) {
  requireOtherMember(actorId, targetId);
  const { restricted, reason } = input;
  const revoked = await withModerator(actorId, 'MEMBERS', async (tx) => {
    await checkRestriction(tx, targetId, restricted);
    if (restricted) await tx.memberRestriction.create({ data: { userId: targetId } });
    else await tx.memberRestriction.delete({ where: { userId: targetId } });

    await tx.auditEntry.create({
      data: { targetId, actorId, action: restricted ? 'MEMBER:RESTRICT' : 'MEMBER:RESTORE', reason },
    });
    if (!restricted) return [];
    // 삭제와 동시에 세션 번호만 받아 실제로 폐기한 연결을 빠짐없이 찾는다. 인증 토큰은 읽지 않는다.
    return tx.$queryRaw<
      { id: string }[]
    >`DELETE FROM public.sessions WHERE user_id = ${targetId} RETURNING id`;
  });
  for (const session of revoked) disconnectSession(session.id);
  return { restricted };
}
