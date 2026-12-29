/*
 * app은 Next.js의 URL 구조를 정의하고 각 주소를 기능별 화면에 연결한다.
 * 헤더에서 알림 전체 보기로 이동했을 때 도착하는 페이지다.
 */

import { NotificationInbox } from '@/features/notifications/NotificationInbox';

export const metadata = { title: '알림' };

/** 알림의 추가 조회와 읽음 처리, 관련 화면 이동을 담당하는 NotificationInbox를 연다. */
export default function NotificationsPage() {
  return <NotificationInbox />;
}
