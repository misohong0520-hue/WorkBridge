/*
 * modules/chat은 계약 전 문의와 계약 대화를 다룬다.
 * 이 파일은 두 대화의 저장 위치를 유지하면서 내 메시지함과 상단의 안 읽은 메시지 수를 함께 만든다.
 */

import { withActor } from '../../lib/prisma.js';

type InboxRow = {
  kind: 'INQUIRY' | 'CONTRACT';
  id: string;
  projectId: string | null;
  title: string | null;
  counterpartId: string;
  name: string;
  image: string | null;
  lastMessage: string;
  updatedAt: Date;
  unreadCount: number;
};

/** 대화 목록에는 상대의 공개 정보만 보낸다. 파일만 보낸 경우에는 저장 경로 대신 첨부 표시를 보여준다. */
function presentConversation(row: InboxRow) {
  return {
    kind: row.kind,
    id: row.id,
    counterpart: { id: row.counterpartId, name: row.name, image: row.image },
    project: row.projectId ? { id: row.projectId, title: row.title ?? '종료된 공고' } : null,
    lastMessage: row.lastMessage || '첨부파일',
    updatedAt: row.updatedAt.toISOString(),
    unreadCount: row.unreadCount,
  };
}

/**
 * 각 대화에서 가장 최근 메시지 한 건과 내 읽음 위치 이후의 상대 메시지 수만 가져온다.
 * LATERAL은 바로 왼쪽의 대화 번호를 사용해 마지막 한 건을 찾는다. 빈 대화는 목록에 나타나지 않는다.
 * 두 종류의 결과를 한 번에 읽어 상단 숫자와 목록의 안 읽은 개수가 같은 시점을 기준으로 계산되게 한다.
 */
export function getInbox(userId: string) {
  return withActor(userId, async (tx) => {
    const rows = await tx.$queryRaw<InboxRow[]>`
      WITH conversations AS (
        SELECT 'INQUIRY' AS kind, i.id, i.project_id,
          CASE WHEN i.host_id=${userId} THEN i.member_id ELSE i.host_id END AS other_id,
          latest.text, latest.created_at,
          (SELECT count(*)::int FROM inquiry_messages m
            WHERE m.inquiry_id=i.id AND m.sender_id<>${userId}
              AND m.sequence>COALESCE(r.sequence,0)) AS unread
        FROM inquiries i
        JOIN LATERAL (
          SELECT text, created_at FROM inquiry_messages WHERE inquiry_id=i.id ORDER BY sequence DESC LIMIT 1
        ) latest ON true
        LEFT JOIN inquiry_reads r ON r.inquiry_id=i.id AND r.user_id=${userId}
        WHERE ${userId} IN (i.host_id,i.member_id)

        UNION ALL

        SELECT 'CONTRACT', c.id, c.project_id,
          CASE WHEN c.client_id=${userId} THEN c.freelancer_id ELSE c.client_id END,
          latest.text, latest.created_at,
          (SELECT count(*)::int FROM chat_messages m
            WHERE m.contract_id=c.id AND m.sender_id<>${userId}
              AND m.sequence>COALESCE(r.sequence,0))
        FROM contracts c
        JOIN LATERAL (
          SELECT text, created_at FROM chat_messages WHERE contract_id=c.id ORDER BY sequence DESC LIMIT 1
        ) latest ON true
        LEFT JOIN chat_reads r ON r.contract_id=c.id AND r.user_id=${userId}
        WHERE ${userId} IN (c.client_id,c.freelancer_id)
      )
      SELECT x.kind, x.id, x.project_id AS "projectId", p.title, u.id AS "counterpartId",
        u.name, u.image, left(x.text,120) AS "lastMessage", x.created_at AS "updatedAt", x.unread AS "unreadCount"
      FROM conversations x JOIN users u ON u.id=x.other_id
      LEFT JOIN projects p ON p.id=x.project_id AND p.deleted_at IS NULL AND p.status<>'DRAFT'
      ORDER BY x.created_at DESC, x.id DESC
    `;
    const items = rows.map(presentConversation);
    return { items, unreadCount: items.reduce((sum, item) => sum + item.unreadCount, 0) };
  });
}
