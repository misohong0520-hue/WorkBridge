/*
 * modules/notifications 폴더는 회원별 알림을 기록하고 목록과 읽음 상태를 여러 화면에서 공유하도록 돕는다.
 * 이 파일은 조회 시작점이나 읽음 기준이 되는 알림 ID를 검증하고 로그인한 수신자의 요청을 처리한다.
 */

import type { RequestHandler } from 'express';
import { z } from 'zod';

import { getNotifications, readNotification, readNotificationsThrough } from './notification.service.js';

const notificationId = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);

/** 이어서 볼 기준 ID가 있으면 확인한 뒤 알림 목록, 전체 미확인 건수와 다음 조회에 쓸 ID를 보낸다. */
export const listNotifications: RequestHandler = async (request, response) => {
  const cursor = notificationId.optional().parse(request.query.cursor);
  response.json(await getNotifications(request.user!.id, cursor));
};

/** 화면에서 확인한 최신 알림 ID까지 일괄 읽음을 요청하고 변경 건수와 남은 미확인 건수를 반환한다. */
export const markAllRead: RequestHandler = async (request, response) => {
  const { throughId } = z.strictObject({ throughId: notificationId }).parse(request.body);
  response.json(await readNotificationsThrough(request.user.id, throughId));
};

/** 경로로 받은 알림 ID와 세션의 수신자 ID를 함께 전달해 읽음 시각이 반영된 알림 한 건을 반환한다. */
export const markNotificationRead: RequestHandler = async (request, response) => {
  const id = notificationId.parse(request.params.id);
  response.json(await readNotification(request.user!.id, id));
};
