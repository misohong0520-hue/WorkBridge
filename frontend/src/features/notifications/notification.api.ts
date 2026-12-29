/*
 * features/notifications 폴더는 실시간 알림 수신과 알림함 조회, 개별·일괄 읽음 처리를 담당한다.
 * 이 파일은 알림 페이지를 요청하고 읽음 처리할 한 건 또는 범위를 서버에 전달한다.
 */

import type { components } from '@/generated/api';
import { api } from '@/lib/api';

export type Notification = components['schemas']['Notification'];
type NotificationPage = components['schemas']['NotificationPage'];

/** 커서는 다음 목록을 어디서부터 읽을지 서버가 알려 주는 표시다. 첫 요청에서는 생략하고 이후에는 직전 응답의 값을 사용한다. */
export function getNotifications(cursor: string | null, signal: AbortSignal) {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return api<NotificationPage>(`/notifications${query}`, { signal });
}

/** 현재 확인한 최신 알림 ID까지 읽음 처리를 요청한다. 실제로 바뀐 건수와 남은 미확인 수를 받는다. */
export function readAllNotifications(throughId: string) {
  return api<{ count: number; unreadCount: number }>('/notifications/read-all', {
    method: 'PATCH',
    body: JSON.stringify({ throughId }),
  });
}

/** 선택한 알림을 읽음 처리하고 서버가 현재 열 수 있는 화면으로 연결한 알림 한 건을 받는다. */
export function readNotification(id: string) {
  return api<Notification>(`/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' });
}
