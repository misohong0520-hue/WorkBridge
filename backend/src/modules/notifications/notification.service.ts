/*
 * modules/notifications 폴더는 회원별 알림을 기록하고 목록과 읽음 상태를 여러 화면에서 공유하도록 돕는다.
 * 이 파일은 업무 변경과 알림을 함께 저장하고, 수신자별 조회와 읽음 범위, 후기 알림에서 열 수 있는 화면을 정한다.
 */

import { randomUUID } from 'node:crypto';

import type { Prisma } from '../../generated/prisma/client.js';
import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { emitRead, type NotificationEvent } from '../../realtime/notification.socket.js';
import { clientProfileFilter, freelancerProfileFilter } from '../profile/profile.requirements.js';

export type NotificationInput = {
  recipientId: string;
  type: string;
  title: string;
  message: string;
  link: string;
  // 같은 사건을 양쪽에 알릴 수 있다. DB는 수신자와 사건 키가 모두 같은 알림만 중복으로 막는다.
  eventKey: string;
};

const PAGE_SIZE = 20;
const notificationFields = {
  id: true,
  eventKey: true,
  type: true,
  title: true,
  message: true,
  link: true,
  readAt: true,
  createdAt: true,
} as const;
type StoredNotification = Prisma.NotificationGetPayload<{ select: typeof notificationFields }>;
const reviewPrefix = 'review:';

/** 후기 작성과 알림 조회가 같은 사건 번호로 해당 후기를 찾게 한다. */
export function reviewEventKey(id: string) {
  return reviewPrefix + id;
}

/** 수신한 후기의 공개 프로필이 닫혔으면 당사자만 보는 계약 상세로 연결한다. 내부 사건 번호는 응답에 포함하지 않는다. */
async function publicNotifications(
  tx: Prisma.TransactionClient,
  recipientId: string,
  rows: StoredNotification[],
) {
  const ids = rows
    .filter(({ type, eventKey }) => type === 'REVIEW_CREATED' && eventKey.startsWith(reviewPrefix))
    .map(({ eventKey }) => eventKey.slice(reviewPrefix.length));
  const links = new Map<string, string>();
  // 후기 등록 뒤에 회사명이나 활동 분야를 지울 수 있다. 현재 페이지의 후기만 한 번에 대조하고 원래 링크는 보존한다.
  if (ids.length) {
    const hidden = await tx.review.findMany({
      where: {
        id: { in: ids },
        targetId: recipientId,
        contract: { OR: [{ clientId: recipientId }, { freelancerId: recipientId }] },
        OR: [
          { targetRole: 'CLIENT', target: { profile: { isNot: clientProfileFilter } } },
          { targetRole: 'FREELANCER', target: { profile: { isNot: freelancerProfileFilter } } },
        ],
      },
      select: { id: true, contractId: true },
    });
    for (const review of hidden) links.set(reviewEventKey(review.id), '/contracts/' + review.contractId);
  }
  return rows.map(({ eventKey, ...notice }) => ({
    ...notice,
    link: links.get(eventKey) ?? notice.link,
  }));
}

/** 수신자별 저장 순서가 정해지면 알림을 한 번에 저장한다. 커밋 후 소켓으로 알릴 ID와 수신자 ID만 돌려준다. */
export async function notify(
  tx: Prisma.TransactionClient,
  items: NotificationInput[],
): Promise<NotificationEvent[]> {
  if (!items.length) return [];
  // 같은 수신자의 다른 알림이 먼저 저장을 시작했다면 완료될 때까지 기다린 뒤 이 묶음의 도착 시각을 정한다.
  const recipients = [...new Set(items.map((entry) => entry.recipientId))];
  const [clock] = await tx.$queryRaw<
    { now: Date }[]
  >`SELECT public.wb_notification_time(${recipients}::text[]) AS now`;
  // 지원서 접수 알림은 의뢰인만 읽을 수 있다. 저장 전에 ID를 만들어 두면 지원자 권한으로 알림을 다시 읽을 필요가 없다.
  const rows = items.map((entry) => ({ ...entry, id: randomUUID(), createdAt: clock.now }));
  await tx.notification.createMany({ data: rows });
  return rows.map(({ id, recipientId }) => ({ id, recipientId }));
}

/**
 * 본인 알림만 최신순으로 읽는다. 다른 사람의 알림을 시작점으로 지정하면 400으로 중단한다.
 * 한 페이지의 목록과 별개로 전체 미확인 건수를 세고 다음 페이지가 있을 때만 이어서 볼 ID를 준다.
 */
export function getNotifications(recipientId: string, cursor?: string) {
  /** 로그인한 회원의 커서를 확인하고 그다음 페이지와 전체 미확인 건수를 가져온다. */
  async function readPage(tx: Prisma.TransactionClient) {
    if (cursor) {
      const anchor = await tx.notification.findFirst({
        where: { id: cursor, recipientId },
        select: { id: true },
      });
      if (!anchor) throw new AppError(400, '알림 목록의 시작 지점이 올바르지 않습니다.');
    }
    const rows = await tx.notification.findMany({
      where: { recipientId },
      select: notificationFields,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      // 기준 알림은 지난 페이지에 이미 표시했다. 그다음부터 한 건 더 읽어 다음 페이지 유무를 판단한다.
      ...(cursor && { cursor: { id: cursor }, skip: 1 }),
      take: PAGE_SIZE + 1,
    });
    const unreadCount = await tx.notification.count({ where: { recipientId, readAt: null } });
    const items = await publicNotifications(tx, recipientId, rows.slice(0, PAGE_SIZE));
    const nextCursor = rows.length > PAGE_SIZE ? items.at(-1)?.id : null;
    return { items, unreadCount, nextCursor: nextCursor ?? null };
  }
  // 목록 조회 직후 다른 탭이 읽거나 새 알림이 저장돼도 이 응답의 목록과 건수는 같은 시점을 기준으로 한다.
  return withActor(recipientId, readPage, { isolationLevel: 'RepeatableRead' });
}

/**
 * 첫 페이지를 열었을 때의 최신 알림을 기준으로 그보다 나중에 도착한 알림을 제외한다.
 * 본인의 기준 알림과 그 이전의 미확인 알림만 읽음으로 바꾸고 변경 건수와 남은 건수를 반환한다.
 */
export async function readNotificationsThrough(recipientId: string, throughId: string) {
  const result = await withActor(recipientId, async (tx) => {
    const anchor = await tx.notification.findFirst({
      where: { id: throughId, recipientId },
      select: { createdAt: true },
    });
    if (!anchor) throw new AppError(404, '기준 알림을 찾을 수 없습니다.');
    const { count } = await tx.notification.updateMany({
      where: {
        recipientId,
        readAt: null,
        // 생성 시각이 같은 알림은 목록과 동일한 ID 정렬 기준으로 읽음 범위를 나눈다.
        OR: [
          { createdAt: { lt: anchor.createdAt } },
          { createdAt: anchor.createdAt, id: { lte: throughId } },
        ],
      },
      data: { readAt: new Date() },
    });
    const unreadCount = await tx.notification.count({ where: { recipientId, readAt: null } });
    return { count, unreadCount };
  });
  if (result.count) emitRead({ recipientId, id: throughId });
  return result;
}

/** 본인 알림을 처음 읽을 때만 시각을 기록하고 소켓으로 알린다. 여러 번 눌러도 처음 읽은 시각을 유지한다. */
export async function readNotification(recipientId: string, id: string) {
  const { notification, changed } = await withActor(recipientId, async (tx) => {
    const updated = await tx.notification.updateMany({
      where: { id, recipientId, readAt: null },
      data: { readAt: new Date() },
    });
    // 변경 건수가 0이어도 이미 읽은 알림일 수 있다. 같은 수신자 조건으로 조회해 기존 기록과 없는 알림을 구별한다.
    const row = await tx.notification.findFirst({
      where: { id, recipientId },
      select: notificationFields,
    });
    if (!row) throw new AppError(404, '알림을 찾을 수 없습니다.');
    const [notification] = await publicNotifications(tx, recipientId, [row]);
    return { notification, changed: updated.count === 1 };
  });
  if (changed) emitRead({ id, recipientId });
  return notification;
}
