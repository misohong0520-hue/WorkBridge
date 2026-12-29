/*
 * features/notifications 폴더는 실시간 알림 수신과 알림함 조회, 개별·일괄 읽음 처리를 담당한다.
 * 이 파일은 페이지 경계의 중복 제거와 알림 링크 허용 범위를 검증한다.
 */

import { describe, expect, it } from 'vitest';

import { distinctNotifications, getNotificationPath } from './notification.utils';

describe('실시간 알림', () => {
  it('페이지 경계가 겹쳐도 최근 알림의 순서와 읽음 상태를 유지한다', () => {
    const latest = {
      id: 'new',
      link: '/me/applications',
      type: 'APPLICATION_ACCEPTED',
      title: '지원 결과',
      message: '지원 결과입니다.',
      createdAt: '2030-03-01T00:00:00.000Z',
      readAt: '2030-03-02T00:00:00.000Z',
    };
    const older = { ...latest, id: 'older' };
    // 같은 알림이 이전 페이지에서는 아직 미확인으로 남아 있어도 새 페이지의 읽음 상태를 유지해야 한다.
    const pages = [{ items: [latest] }, { items: [{ ...latest, readAt: null }, older] }];
    expect(distinctNotifications(pages)).toEqual([latest, older]);
  });
  it.each([
    '/invitations',
    '/me/applications',
    '/projects/my-project/applicants',
    '/contracts/123_abc',
    '/clients/A_2#reviews',
    '/freelancers/trade-01#reviews',
  ])('내부 알림 경로를 연다 %s', (path) => expect(getNotificationPath(path)).toBe(path));
  // 외부 주소뿐 아니라 상위 경로 이동, 인증 API, 허용하지 않은 프로필 영역도 차단하는지 확인한다.
  it.each([
    'https://example.org/',
    '//example.org/',
    '/contracts/../forbidden',
    '/api/auth/sign-out',
    '/invitations/other',
    '/invitations?next=https://example.org',
    '/clients/abc#settings',
    '/freelancers/../#reviews',
  ])('알림 대상 이외의 경로를 열지 않는다 %s', (path) => expect(getNotificationPath(path)).toBeNull());
});
