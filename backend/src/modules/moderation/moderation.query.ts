/*
 * modules/moderation은 신고와 회원 관리를 담당한다.
 * 이 파일은 신고자·담당자별 목록과 내부 처리 이력에서 화면에 필요한 항목만 골라 반환한다.
 */

import type { Prisma } from '../../generated/prisma/client.js';
import { withActor } from '../../lib/prisma.js';
import { requireOtherMember, reviewableBy, withModerator } from './moderation.access.js';
import type { MemberQuery, ReportQuery } from './moderation.schema.js';

const pageSize = 20;
const historyLimit = 100;
const newestFirst = [
  { createdAt: 'desc' },
  { id: 'desc' },
] satisfies Prisma.ReportOrderByWithRelationInput[];

// 접수 직후와 목록·처리 결과에 같은 공개 필드를 쓴다. 신고자 식별자와 관리자 메모는 포함하지 않는다.
export const reportFields = {
  id: true,
  target: { select: { id: true, name: true, profile: { select: { role: true } } } },
  reason: true,
  status: true,
  result: true,
  createdAt: true,
  updatedAt: true,
} as const;

/** 같은 시각의 기록은 번호로 순서를 정해 페이지를 넘길 때 항목이 뒤섞이지 않도록 한다. */
function pageParams(page: number) {
  return { skip: (page - 1) * pageSize, take: pageSize, orderBy: newestFirst };
}

/** 조회자별 접근 조건에 선택한 처리 상태를 더해 목록과 총건수에 같은 기준을 적용한다. */
async function listReports(
  tx: Prisma.TransactionClient,
  access: Prisma.ReportWhereInput,
  query: ReportQuery,
) {
  const where = { ...access, status: query.status };
  const items = await tx.report.findMany({ where, ...pageParams(query.page), select: reportFields });
  return { items, total: await tx.report.count({ where }) };
}

/** 신고 담당자라도 내 신고 화면에는 자신이 제출한 건만 표시한다. */
export function myReports(actorId: string, query: ReportQuery) {
  return withActor(actorId, (tx) => listReports(tx, { reporterId: actorId }, query));
}

/** 신고 담당자의 권한을 다시 확인하고 본인이 당사자가 아닌 건만 조회한다. */
export function reviewQueue(actorId: string, query: ReportQuery) {
  return withModerator(actorId, 'REPORTS', (tx) => listReports(tx, reviewableBy(actorId), query));
}

/** 회원 이름은 일부가 일치하면 찾고 번호는 전체가 일치해야 한다. 이용 제한 여부를 함께 지정할 수 있다. */
function memberFilter({ search, state }: MemberQuery): Prisma.UserWhereInput {
  const where: Prisma.UserWhereInput = {};
  if (state === 'ACTIVE') where.restriction = { is: null };
  if (state === 'RESTRICTED') where.restriction = { isNot: null };
  if (search) {
    // 검색어의 퍼센트, 밑줄, 역슬래시를 이름의 일부로 취급해 의도하지 않은 회원이 검색되지 않도록 한다.
    const escaped = search.replace(/[\\%_]/g, '\\$&');
    where.OR = [{ name: { contains: escaped, mode: 'insensitive' } }, { id: search }];
  }
  return where;
}

/** 회원 담당자에게 검색 결과와 건수를 전달한다. 이메일과 로그인 정보는 읽지 않는다. */
export function members(actorId: string, query: MemberQuery) {
  return withModerator(actorId, 'MEMBERS', async (tx) => {
    const where = memberFilter(query);
    const items = await tx.user.findMany({
      where,
      ...pageParams(query.page),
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

/** 담당 업무와 대상의 존재를 확인한다. 관련된 신고나 없는 대상은 404로 처리하고 다른 업무의 이력을 섞지 않는다. */
export function history(actorId: string, targetId: string, area: 'MEMBER' | 'REPORT') {
  const permission = area === 'REPORT' ? 'REPORTS' : 'MEMBERS';
  return withModerator(actorId, permission, async (tx) => {
    if (area === 'REPORT') {
      await tx.report.findFirstOrThrow({
        where: { id: targetId, ...reviewableBy(actorId) },
        select: { id: true },
      });
    } else {
      requireOtherMember(actorId, targetId);
      await tx.user.findUniqueOrThrow({ where: { id: targetId }, select: { id: true } });
    }
    return tx.auditEntry.findMany({
      where: { targetId, action: { startsWith: area + ':' } },
      select: {
        id: true,
        actor: { select: { name: true } },
        action: true,
        reason: true,
        createdAt: true,
      },
      orderBy: newestFirst,
      take: historyLimit,
    });
  });
}
