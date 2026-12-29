/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 활동별로 필요한 필드와 기술명 표준화, 평가 대상에 맞는 후기 태그 및 기존 입력 형식의 호환성을 확인한다.
 */

import { describe, expect, it } from 'vitest';

import { reviewSchema, validTags } from '../src/modules/contract-reviews/review.schema.js';
import { missingProfileFields, prepareProfile } from '../src/modules/profile/profile.requirements.js';
import { profileSchema } from '../src/modules/profile/profile.schema.js';

describe('역할별 프로필 입력과 후기', () => {
  const profile = {
    role: 'FREELANCER',
    bio: '개발자',
    skills: ['TypeScript'],
    companyName: null,
    industry: null,
    category: '개발',
    yearsExperience: 0,
    hourlyRate: 50000,
  } as const;
  it('신입 경력 0년을 허용하고 프리랜서의 포트폴리오와 의뢰인 회사 정보를 구분한다', () => {
    const freelancer = { ...profile, skills: [...profile.skills] };
    expect(missingProfileFields(freelancer, true)).toEqual([]);
    expect(missingProfileFields(freelancer, false)).toEqual(['portfolio']);
    expect(missingProfileFields({ ...freelancer, role: 'CLIENT' }, false)).toEqual([
      'companyName',
      'industry',
    ]);
    expect(() => prepareProfile('FREELANCER', { industry: '교육' })).toThrow();
    expect(profileSchema.safeParse({ role: 'CLIENT' }).success).toBe(false);
    expect(profileSchema.safeParse({ website: 'http://example.org' }).success).toBe(false);
  });
  it('같은 기술의 대소문자, 띄어쓰기, 점 표기를 정리한다', () => {
    expect(
      prepareProfile('FREELANCER', { skills: ['Node.js', 'NODE JS', 'NodeJS', 'C++', 'C#'] }).skills,
    ).toEqual(['Node.js', 'C++', 'C#']);
  });
  it('별점과 후기만 있는 기존 형식을 유지하고 중복 태그와 상대 역할의 태그를 거부한다', () => {
    const review = { rating: 5, comment: '만족합니다.' };
    expect(reviewSchema.parse(review)).toEqual(review);
    expect(reviewSchema.safeParse({ ...review, tags: ['책임감', '책임감'] }).success).toBe(false);
    // 첫 인수는 작성자가 의뢰인인지 나타낸다. 평가 대상에 맞는 태그만 허용하므로 방향을 바꾸면 허용 목록도 달라진다.
    expect(validTags(true, ['책임감', '기술력'])).toBe(true);
    expect(validTags(false, ['책임감'])).toBe(false);
    expect(validTags(false, ['신속한 피드백'])).toBe(true);
    expect(validTags(true, ['신속한 피드백'])).toBe(false);
  });
});
