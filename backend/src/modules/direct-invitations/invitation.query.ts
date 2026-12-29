/*
 * modules/direct-invitations는 회원이 주고받는 직접 의뢰를 관리한다.
 * 이 파일은 같은 조회 규칙으로 기존 전체 목록과 화면에서 쓸 방향별·상태별 이력을 만든다.
 */
import type { z } from 'zod';

import { type Invitation, Prisma } from '../../generated/prisma/client.js';
import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import type { expirationReason, InvitationQuery } from './invitation.schema.js';

const PAGE_SIZE = 10;
type HistoryRow = Invitation & {
  clientName: string;
  freelancerName: string;
  title: string | null;
  budget: number | null;
  duration: number | null;
  deadline: Date | null;
  expirationReason: z.infer<typeof expirationReason> | null;
};

/** 발송 당시와 같은 버전의 유효한 대기 건만 현재 공고 조건을 보여 준다. 이미 처리한 기록은 원래 상태를 유지한다. */
function presentInvitation(row: HistoryRow) {
  const { title, budget, duration, deadline, ...entry } = row;
  const status = row.expirationReason ? 'EXPIRED' : row.status;
  const terms =
    status === 'PENDING' && budget !== null && duration !== null && deadline
      ? { budget, duration, deadline }
      : null;
  return {
    ...entry,
    status,
    title: title ?? '삭제된 프로젝트',
    projectAvailable: title !== null,
    terms,
  };
}

/** 다른 회원이나 반대 방향의 의뢰 번호로 페이지를 건너뛸 수 없다. 응답으로 상태가 바뀌어도 정렬 위치는 유지한다. */
async function pageBoundary(
  tx: Prisma.TransactionClient,
  userId: string,
  { cursor, direction }: InvitationQuery,
) {
  if (!cursor) return Prisma.empty;
  const anchor = await tx.invitation.findFirst({
    where: { id: cursor, OR: [{ clientId: userId }, { freelancerId: userId }] },
    select: { id: true, createdAt: true, clientId: true, freelancerId: true },
  });
  if (
    !anchor ||
    (direction === 'sent' && anchor.clientId !== userId) ||
    (direction === 'received' && anchor.freelancerId !== userId)
  )
    throw new AppError(400, '현재 의뢰 목록의 시작 위치를 확인해 주세요.', 'INVALID_CURSOR');
  return Prisma.sql`AND (i.created_at, i.id) < (${anchor.createdAt}, ${anchor.id})`;
}

/** 상태를 먼저 계산하고 필터와 개수 제한을 적용한다. 만료된 항목 때문에 답변을 기다리는 목록이 비지 않도록 한다. */
async function readInvitations(tx: Prisma.TransactionClient, userId: string, query?: InvitationQuery) {
  const { direction, status } = query ?? {};
  const boundary = await pageBoundary(tx, userId, query ?? {});
  let member = Prisma.sql`(i.client_id=${userId} OR i.freelancer_id=${userId})`;
  if (direction === 'sent') member = Prisma.sql`i.client_id=${userId}`;
  if (direction === 'received') member = Prisma.sql`i.freelancer_id=${userId}`;
  // 공고가 삭제돼도 당사자는 주고받은 내용을 볼 수 있다. 거절 후 과거에 남은 대기 의뢰도 수락할 수 없다.
  const rows = await tx.$queryRaw<HistoryRow[]>`
    WITH history AS (
      SELECT i.id, i.project_id AS "projectId", i.project_version AS "projectVersion",
        i.client_id AS "clientId", i.freelancer_id AS "freelancerId", i.message,
        i.status::text AS status, i.created_at AS "createdAt", i.responded_at AS "respondedAt",
        i.contract_id AS "contractId", c.name AS "clientName", f.name AS "freelancerName",
        p.title, p.budget, p.duration, p.deadline,
        CASE
          WHEN i.status <> 'PENDING' THEN NULL
          WHEN p.id IS NULL THEN 'PROJECT_UNAVAILABLE'
          WHEN p.status <> 'OPEN' OR p.deadline <= statement_timestamp() THEN 'RECRUITMENT_ENDED'
          WHEN p.version <> i.project_version THEN 'PROJECT_CHANGED'
          WHEN a.status = 'REJECTED' THEN 'APPLICATION_REJECTED'
        END AS "expirationReason"
      FROM invitations i
      JOIN users c ON c.id = i.client_id
      JOIN users f ON f.id = i.freelancer_id
      LEFT JOIN projects p ON p.id = i.project_id AND p.deleted_at IS NULL AND p.status <> 'DRAFT'
      LEFT JOIN applications a ON a.project_id = i.project_id AND a.freelancer_id = i.freelancer_id
      WHERE ${member} ${boundary}
    )
    SELECT * FROM history
    ${status ? Prisma.sql`WHERE (CASE WHEN "expirationReason" IS NULL THEN status ELSE 'EXPIRED' END) = ${status}` : Prisma.empty}
    ORDER BY "createdAt" DESC, id DESC
    ${query ? Prisma.sql`LIMIT ${PAGE_SIZE + 1}` : Prisma.empty}
  `;
  return rows.map(presentInvitation);
}

/** 기존 배열 응답도 새 이력과 같은 권한, 만료 판정과 정렬 순서를 사용한다. */
export function listInvitations(userId: string) {
  return withActor(userId, (tx) => readInvitations(tx, userId));
}

/** 한 건을 더 읽어 다음 페이지가 실제로 있을 때만 마지막 의뢰 번호를 함께 보낸다. */
export function getInvitationHistory(userId: string, query: InvitationQuery) {
  return withActor(userId, async (tx) => {
    const rows = await readInvitations(tx, userId, query);
    const items = rows.slice(0, PAGE_SIZE);
    const nextCursor = rows.length > PAGE_SIZE ? items[PAGE_SIZE - 1].id : null;
    return { items, nextCursor };
  });
}
