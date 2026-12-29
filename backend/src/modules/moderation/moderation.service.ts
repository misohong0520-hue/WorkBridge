/*
 * modules/moderation 폴더는 회원 신고 접수와 검토, 이용 제한·해제 및 관리자 조치 이력을 관리한다.
 * 이 파일은 신고 처리와 이용 제한 변경 시 당사자 관계를 확인하고 처리 사유를 감사 이력에 남긴다.
 */

import type { z } from 'zod';

import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { disconnectSession } from '../../realtime/socket.js';
import {
  type decisionSchema,
  type fileSchema,
  type memberQuery,
  type queueQuery,
  reportTransitions,
  type restrictionSchema,
} from './moderation.schema.js';

const pageSize = 20;

/** 1부터 시작하는 페이지 번호를 Prisma가 건너뛸 행 수와 가져올 건수로 바꾼다. */
function pageParams(page: number) {
  return { skip: (page - 1) * pageSize, take: pageSize };
}
const reportFields = {
  id: true,
  target: { select: { id: true, name: true, profile: { select: { role: true } } } },
  reason: true,
  status: true,
  result: true,
  createdAt: true,
  updatedAt: true,
} as const;

/** 자기 신고를 막고 신고할 회원의 프로필을 확인한 뒤 세션 사용자를 신고자로 기록해 접수 내용을 반환한다. */
export function fileReport(actorId: string, input: z.infer<typeof fileSchema>) {
  if (input.targetId === actorId) throw new AppError(400, '자기 자신을 신고할 수 없습니다.');
  return withActor(actorId, async (tx) => {
    await tx.profile.findUniqueOrThrow({ where: { userId: input.targetId }, select: { userId: true } });
    return tx.report.create({ data: { ...input, reporterId: actorId }, select: reportFields });
  });
}

/** 일반 회원은 본인이 낸 신고를, 담당자는 자신이 신고자나 대상자가 아닌 건을 조회한다. 같은 조건으로 총건수도 센다. */
export function reports(actorId: string, { page, status }: z.infer<typeof queueQuery>, admin: boolean) {
  return withActor(actorId, async (tx) => {
    const where = admin
      ? { status, reporterId: { not: actorId }, targetId: { not: actorId } }
      : { reporterId: actorId };
    const items = await tx.report.findMany({
      where,
      ...pageParams(page),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: reportFields,
    });
    return { items, total: await tx.report.count({ where }) };
  });
}

/** 담당자가 관련된 사건을 제외하고 허용된 단계로만 상태를 바꾼다. 처리 결과와 감사 기록은 함께 저장한다. */
export function reviewReport(actorId: string, id: string, input: z.infer<typeof decisionSchema>) {
  return withActor(actorId, async (tx) => {
    const report = await tx.report.findFirstOrThrow({
      where: { id, reporterId: { not: actorId }, targetId: { not: actorId } },
      select: { status: true },
    });
    if (!reportTransitions[report.status].includes(input.status))
      throw new AppError(409, '처리 단계를 다시 확인해 주세요.');
    // result는 신고자에게 공개된다. 검토 중인 메모는 관리자 기록에만 남긴다.
    const result = ['ACTIONED', 'DISMISSED'].includes(input.status) ? input.reason : undefined;
    // 다른 담당자가 먼저 처리했다면 이전 결정을 덮어쓰지 않도록 처음 조회한 상태도 갱신 조건에 넣는다.
    const saved = await tx.report.update({
      where: { id, status: report.status },
      data: { status: input.status, result },
      select: reportFields,
    });
    await tx.auditEntry.create({
      data: { targetId: id, actorId, action: 'REPORT:' + input.status, reason: input.reason },
    });
    return saved;
  });
}

/** 이름 일부 또는 정확한 ID로 회원을 찾아 역할·제한 시각과 전체 검색 건수를 반환한다. 검색어가 없으면 전체를 조회한다. */
export function members(actorId: string, { page, search }: z.infer<typeof memberQuery>) {
  return withActor(actorId, async (tx) => {
    const where = search
      ? { OR: [{ name: { contains: search, mode: 'insensitive' as const } }, { id: search }] }
      : {};
    const items = await tx.user.findMany({
      where,
      ...pageParams(page),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        name: true,
        createdAt: true,
        profile: { select: { role: true } },
        restriction: { select: { restrictedAt: true } },
      },
    });
    return { items, total: await tx.user.count({ where }) };
  });
}

/**
 * 본인에 대한 조치를 막고 대상 회원의 이용 제한·해제와 담당자 사유를 함께 기록한다.
 * 제한할 때는 기존 세션도 삭제하고 DB 변경이 확정된 뒤 그 세션의 실시간 연결을 끊는다.
 */
export async function restrictMember(
  actorId: string,
  targetId: string,
  input: z.infer<typeof restrictionSchema>,
) {
  if (actorId === targetId) throw new AppError(403, '본인에게는 적용할 수 없습니다.');
  const sessions = await withActor(actorId, async (tx) => {
    await tx.user.findUniqueOrThrow({ where: { id: targetId }, select: { id: true } });
    const revoked: string[] = [];
    if (input.restricted) {
      await tx.memberRestriction.create({ data: { userId: targetId } });
      // DB의 로그인 기록을 지워도 이미 연결된 소켓은 남을 수 있다. 삭제 전에 연결을 찾을 세션 ID만 모아 둔다.
      const sessions = await tx.session.findMany({ where: { userId: targetId }, select: { id: true } });
      revoked.push(...sessions.map((s) => s.id));
      await tx.session.deleteMany({ where: { userId: targetId } });
    } else {
      await tx.memberRestriction.delete({ where: { userId: targetId } });
    }
    await tx.auditEntry.create({
      data: {
        targetId,
        actorId,
        action: input.restricted ? 'MEMBER:RESTRICT' : 'MEMBER:RESTORE',
        reason: input.reason,
      },
    });
    return revoked;
  });
  for (const session of sessions) disconnectSession(session);
  return { restricted: input.restricted };
}

/** 회원이나 신고 한 건의 조치 이력을 담당자 이름과 함께 최근 100건까지 반환한다. 자신이 관련된 신고의 이력은 볼 수 없다. */
export function audit(actorId: string, targetId: string, area: 'MEMBER' | 'REPORT') {
  return withActor(actorId, async (tx) => {
    if (area === 'REPORT')
      await tx.report.findFirstOrThrow({
        where: { id: targetId, reporterId: { not: actorId }, targetId: { not: actorId } },
        select: { id: true },
      });
    return tx.auditEntry.findMany({
      where: { targetId, action: { startsWith: area + ':' } },
      select: {
        id: true,
        actor: { select: { name: true } },
        action: true,
        reason: true,
        createdAt: true,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100,
    });
  });
}
