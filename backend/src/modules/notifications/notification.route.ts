/*
 * modules/notifications 폴더는 회원별 알림을 기록하고 목록과 읽음 상태를 여러 화면에서 공유하도록 돕는다.
 * 이 파일은 로그인한 사용자가 자신의 알림을 조회하거나 한 건 또는 여러 건을 읽음으로 바꿀 경로를 등록한다.
 */

import { Router } from 'express';

import { requireAuth } from '../../middleware/auth.middleware.js';
import { listNotifications, markAllRead, markNotificationRead } from './notification.controller.js';

export const notificationRouter = Router();

// 알림 생성은 사건이 발생한 업무 서비스가 맡고 여기서는 조회와 읽음 처리만 허용한다.
notificationRouter.get('/notifications', requireAuth, listNotifications);
notificationRouter.patch('/notifications/read-all', requireAuth, markAllRead);
notificationRouter.patch('/notifications/:id/read', requireAuth, markNotificationRead);
