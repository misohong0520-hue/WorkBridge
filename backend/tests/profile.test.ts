/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 프리랜서 찾기의 조건과 기본값, 프로필 부분 수정, 포트폴리오 링크 및 공개 범위의 입력 규칙을 검사한다.
 */

import { describe, expect, it } from 'vitest';

import {
  freelancerQuerySchema,
  portfolioSchema,
  portfolioVisibilitySchema,
  profileSchema,
} from '../src/modules/profile/profile.schema.js';

describe('공개 프리랜서 검색 조건', () => {
  it('기본값을 적용하고 페이지 번호와 검색어를 정리한다', () => {
    expect(freelancerQuerySchema.parse({ search: '  개발 ', page: '2' })).toEqual({
      page: 2,
      pageSize: 12,
      search: '개발',
      skill: '',
    });
  });

  it.each([
    { page: '0' },
    { pageSize: '101' },
    { page: '1.2' },
    { search: '가'.repeat(201) },
    { skill: 'a'.repeat(41) },
    { search: ['a', 'b'] },
  ])('허용 범위 밖의 필터를 거절한다', (query) => {
    expect(freelancerQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('프로필 수정 권한과 포트폴리오 공개 범위', () => {
  it('부분 수정 시 나머지 필드를 초기화하지 않는다', () => {
    expect(profileSchema.parse({ bio: '  소개  ' })).toEqual({ bio: '소개' });
    expect(profileSchema.safeParse({}).success).toBe(false);
  });

  it('수정 요청으로 역할 또는 소유자를 지정할 수 없다', () => {
    expect(profileSchema.safeParse({ role: 'CLIENT', bio: '소개' }).success).toBe(false);
    expect(portfolioVisibilitySchema.safeParse({ userId: 'other', isPublic: true }).success).toBe(false);
    expect(portfolioVisibilitySchema.safeParse({ isPublic: 'false' }).success).toBe(false);
  });

  it('포트폴리오의 기본값은 비공개이고 링크는 HTTPS만 허용한다', () => {
    const work = { title: '디자인 시안', url: 'https://example.org/works' };
    expect(portfolioSchema.parse(work).isPublic).toBe(false);
    // 폼에서 받은 문자열 false는 비어 있지 않아 조건문에서 참으로 취급된다. 공개 여부를 정할 때는 문자열의 뜻을 확인해야 한다.
    expect(portfolioSchema.parse({ ...work, isPublic: 'false' }).isPublic).toBe(false);
    expect(portfolioSchema.safeParse({ ...work, url: 'http://example.org' }).success).toBe(false);
    expect(portfolioSchema.safeParse({ ...work, objectKey: 'other' }).success).toBe(false);
  });
});
