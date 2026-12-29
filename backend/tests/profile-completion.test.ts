/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 공고 게시와 지원 전에 빠진 프로필 항목을 정확히 알려주는지 검사한다. 신입 경력 0년도 입력값으로 본다.
 */

import { describe, expect, it } from 'vitest';

import { validatePortfolioFile } from '../src/modules/profile/portfolio.file.js';
import { missingProfileFields, prepareProfile } from '../src/modules/profile/profile.requirements.js';
import { profileSchema } from '../src/modules/profile/profile.schema.js';

const profile = {
  role: 'CLIENT' as const,
  bio: '소개',
  industry: '교육',
  companyName: '개인',
  category: null,
  skills: [],
  yearsExperience: null,
  hourlyRate: null,
};
describe('역할별 필수 항목', () => {
  it('의뢰인은 사진과 웹사이트가 없어도 게시할 수 있지만 공백 회사명은 거부한다', () => {
    expect(missingProfileFields(profile, false)).toEqual([]);
    expect(missingProfileFields({ ...profile, bio: ' ', companyName: ' ' }, true)).toEqual([
      'bio',
      'companyName',
    ]);
  });
  it('신입 0년과 비공개 포트폴리오를 인정하고 미입력 항목을 구분한다', () => {
    const freelancer = { ...profile, role: 'FREELANCER' as const };
    expect(missingProfileFields(freelancer, false)).toEqual([
      'category',
      'skills',
      'yearsExperience',
      'hourlyRate',
      'portfolio',
    ]);
    expect(
      missingProfileFields(
        { ...freelancer, category: '개발', skills: ['React'], yearsExperience: 0, hourlyRate: 20000 },
        true,
      ),
    ).toEqual([]);
  });
  it('역할 간 입력과 외부 객체 참조를 거부한다', () => {
    expect(() => prepareProfile('CLIENT', { hourlyRate: 1 })).toThrow();
    expect(() => prepareProfile('FREELANCER', { companyName: '테스트' })).toThrow();
    for (const bad of [
      { avatar: { objectKey: 'id' } },
      { role: 'CLIENT' },
      { website: 'javascript:alert(1)' },
      { yearsExperience: 1.5 },
      { hourlyRate: 0 },
    ])
      expect(profileSchema.safeParse(bad).success).toBe(false);
  });
  it('기술명의 첫 표기를 유지하고 유사 중복을 정리한다', () => {
    const input = profileSchema.parse({ skills: [' Next.js ', 'NextJS', 'NEXT js', 'C++', 'C#'] });
    expect(prepareProfile('FREELANCER', input).skills).toEqual(['Next.js', 'C++', 'C#']);
  });
  it('이미지라고 주장하는 PDF는 파일 내용을 대조해 거부한다', async () => {
    // 브라우저가 JPEG 형식이라고 보내도 내용은 PDF일 수 있다. 여기서는 파일 맨 앞에 PDF 식별자를 넣는다.
    const file = {
      mimetype: 'image/jpeg',
      buffer: Buffer.from('%PDF-1.4\n%%EOF'),
    } as Express.Multer.File;
    await expect(validatePortfolioFile(file)).rejects.toMatchObject({ code: 'BAD_FILE' });
  });
});
