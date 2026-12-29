/*
 * features/profile 폴더는 공개 프로필 조회와 내 정보 편집에 쓰는 데이터 형식, 입력 검증과 API 요청을 관리한다.
 * 이 파일은 기술명 정리와 길이 제한, 포트폴리오 등록 방식별 검증과 실제 전송 항목을 검사한다.
 */

import { describe, expect, it } from 'vitest';

import { buildPortfolioBody, portfolioFormSchema, profileFormSchema } from './profile.schema';

const sample = {
  title: '  데이터 분석  ',
  kind: 'link',
  url: 'https://example.com/work',
  isPublic: false,
};

describe('프로필 입력', () => {
  it('기술명은 대소문자 중복을 제거하고 소개와 경력의 앞뒤 공백을 지운다', () => {
    const profile = profileFormSchema.parse({
      bio: ' 소개 ',
      career: ' 3년 ',
      skills: 'react, React， TS, , Figma',
    });
    expect(profile).toEqual({ bio: '소개', career: '3년', skills: ['React', 'TS', 'Figma'] });
  });

  it.each([
    { skills: 'a'.repeat(41) },
    { skills: Array.from({ length: 21 }, (_, i) => i).join(',') },
    { bio: 'a'.repeat(1001) },
    { career: 'a'.repeat(2001) },
  ])('표시 가능한 글자 수와 기술 개수를 제한한다', (values) => {
    expect(profileFormSchema.safeParse({ bio: '', skills: '', career: '', ...values }).success).toBe(
      false,
    );
  });
});

describe('포트폴리오 등록', () => {
  it.each(['http://example.com', 'https:bad-link', 'file:///sample.pdf', ''])(
    'HTTPS 주소를 확인한다 [%s]',
    (url) => {
      expect(portfolioFormSchema.safeParse({ ...sample, url }).success).toBe(false);
    },
  );

  // 등록 방식을 바꿔도 폼에는 이전 선택값이 남을 수 있어 서버로 전송할 폼 데이터까지 확인한다.
  it('링크를 선택했을 때 이전에 고른 파일은 전송하지 않는다', () => {
    const file = new File(['example'], 'work.pdf', { type: 'application/pdf' });
    const body = buildPortfolioBody(portfolioFormSchema.parse({ ...sample, file }));
    expect(Object.fromEntries(body)).toEqual({
      title: '데이터 분석',
      url: sample.url,
      isPublic: 'false',
    });
  });

  it('파일을 선택했을 때 이전에 입력한 링크는 전송하지 않는다', () => {
    const file = new File(['example'], 'work.pdf', { type: 'application/pdf' });
    const body = buildPortfolioBody(
      portfolioFormSchema.parse({ ...sample, kind: 'file', file, isPublic: true }),
    );
    expect(body.get('file')).toEqual(file);
    expect(body.has('url')).toBe(false);
    expect(body.get('isPublic')).toBe('true');
  });

  // 정확히 5MB인 파일과 1바이트 초과한 파일로 허용 범위의 경계를 확인한다.
  it('5MB 파일은 등록할 수 있다', () => {
    const file = new File([new ArrayBuffer(5 * 1024 * 1024)], 'work.pdf', { type: 'application/pdf' });
    expect(portfolioFormSchema.safeParse({ ...sample, kind: 'file', file }).success).toBe(true);
  });

  it('파일 누락, 빈 파일, 지원하지 않는 유형, 5MB 초과를 차단한다', () => {
    const empty = new File([], 'empty.pdf', { type: 'application/pdf' });
    const text = new File(['text'], 'sample.txt', { type: 'text/plain' });
    const large = new File([new ArrayBuffer(5 * 1024 * 1024 + 1)], 'large.pdf', {
      type: 'application/pdf',
    });
    // 파일마다 실패했는지만 보면 다른 항목의 오류도 통과할 수 있다. 오류가 실제로 파일 입력란을 가리키는지까지 확인한다.
    for (const file of [undefined, empty, text, large]) {
      const result = portfolioFormSchema.safeParse({ ...sample, kind: 'file', file });
      expect(result.error?.issues[0].path).toEqual(['file']);
    }
  });
});
