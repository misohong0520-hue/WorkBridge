/*
 * features/notifications 폴더는 실시간 알림 수신과 알림함 조회, 개별·일괄 읽음 처리를 담당한다.
 * 이 파일은 페이지 사이에 겹친 알림을 정리하고 클릭했을 때 열 수 있는 내부 경로를 판별한다.
 */

import type { Notification } from './notification.api';

/** 최신 페이지부터 순회하며 같은 ID가 처음 등장할 때의 순서와 읽음 상태만 유지한다. */
export function distinctNotifications(pages: { items: Notification[] }[]) {
  // Map은 ID로 이미 담은 알림을 찾을 수 있고, 나중에 values()로 꺼낼 때 처음 넣은 순서도 유지한다.
  const messages = new Map<string, Notification>();
  for (const page of pages) {
    for (const message of page.items) {
      // 앞 페이지를 다시 읽은 직후 이전 페이지와 경계가 겹칠 수 있다.
      if (!messages.has(message.id)) messages.set(message.id, message);
    }
  }
  return Array.from(messages.values());
}

/** 프로필의 후기 영역과 지정된 업무 화면 경로는 그대로 돌려주고 그 외의 링크는 null로 막는다. */
export function getNotificationPath(link: string) {
  // 서버가 생성한 알림의 앱 내부 경로만 열도록 제한한다.
  if (link === '/invitations') return link;
  if (/^\/(clients|freelancers)\/[A-Za-z0-9_-]{1,128}#reviews$/.test(link)) return link;
  if (!/^\/(projects|contracts|me|payments)(?:\/[A-Za-z0-9_-]+)*$/.test(link)) return null;
  return link;
}
