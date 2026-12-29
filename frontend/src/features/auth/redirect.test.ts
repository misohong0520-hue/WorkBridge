/*
 * features/auth 폴더는 로그인과 가입, 첫 활동 선택, 현재 회원 조회를 담당한다.
 * 이 파일은 인증 후 외부 주소로 빠져나가지 않고 원래 검색 조건도 잃지 않는지 검사한다.
 */

import { describe, expect, it } from 'vitest';

import { safeNext, withNext } from './redirect';
describe('인증 후 이동', () => {
  // 외부 주소에 역슬래시나 탭 문자가 섞인 경우와 복귀 경로가 아예 없는 경우를 함께 검사한다.
  it.each([
    '//other.host',
    'https://other.host',
    '/\\other.host',
    '/\t/other.host',
    'data:text/plain,hello',
    null,
  ])('외부 경로 %s 차단', (path) => expect(safeNext(path)).toBe(''));
  it('검색어가 있는 원래 경로 유지', () => {
    const path = '/projects?search=앱&category=개발';
    expect(withNext('/onboarding', safeNext(path))).toBe('/onboarding?next=' + encodeURIComponent(path));
  });
});
