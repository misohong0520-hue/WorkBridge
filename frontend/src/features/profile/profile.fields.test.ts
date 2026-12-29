/*
 * features/profile 폴더는 공개 프로필 조회와 내 정보 편집에 쓰는 데이터 형식, 입력 검증과 API 요청을 관리한다.
 * 이 파일은 프로필을 편집한 뒤 저장 요청으로 변환할 때 다른 활동의 정보나 직접 입력한 값이 유실되지 않는지 검사한다.
 */

import { describe, expect, it } from 'vitest';

import { profilePayload, toFields } from './profile.fields';
import { profileEditorSchema } from './profile.schema';

// 0년은 유효한 경력이고 목록에 없는 사업 분야도 다시 편집할 수 있어야 하므로 두 값을 함께 넣는다.
const profile = {
  bio: '소개',
  skills: ['TypeScript'],
  career: '기존 경력 보존',
  category: '개발',
  yearsExperience: 0,
  hourlyRate: 50000,
  companyName: '개인',
  industry: '미등록 사업 분야',
  website: null,
};
describe('프로필 편집', () => {
  it('프리랜서 입력에서 경력 0년을 유지하고 의뢰인 필드를 보내지 않는다', () => {
    // 0년은 경력이 없는 신입을 뜻하는 유효한 값이다. 화면의 문자열을 저장할 숫자로 바꾸는 동안 누락되지 않아야 한다.
    const input = profileEditorSchema.parse(toFields(profile));
    expect(profilePayload(input, 'FREELANCER')).toEqual({
      bio: profile.bio,
      career: profile.career,
      skills: profile.skills,
      category: profile.category,
      hourlyRate: 50000,
      yearsExperience: 0,
    });
  });
  it('두 활동을 함께 저장할 때 회사 정보와 프리랜서의 경력·기술을 보존한다', () => {
    const values = profileEditorSchema.parse(toFields(profile));
    expect(profilePayload(values, 'BOTH')).toEqual(profile);
  });
  it('기타 선택 후 직접 작성한 사업 분야를 편집할 수 있다', () => {
    // 목록에 없는 업종은 화면에서 ‘기타’로 보여도 저장할 때는 직접 적은 원래 업종명이 그대로 돌아와야 한다.
    const fields = toFields(profile);
    expect(fields.industry).toBe('기타');
    expect(profilePayload(profileEditorSchema.parse(fields), 'CLIENT')).toEqual({
      bio: '소개',
      industry: profile.industry,
      companyName: '개인',
      website: null,
    });
    expect(profileEditorSchema.safeParse({ ...fields, otherIndustry: '' }).success).toBe(false);
  });
});
