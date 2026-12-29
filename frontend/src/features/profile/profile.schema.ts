/*
 * features/profile 폴더는 공개 프로필 조회와 내 정보 편집에 쓰는 데이터 형식, 입력 검증과 API 요청을 관리한다.
 * 이 파일은 프로필과 작업 등록 폼의 입력 규칙을 정의하고 선택한 등록 방식에 맞는 전송 본문을 만든다.
 */

import { z } from 'zod';

import { parseSkills } from '../projects/manage/project.schema';

/** 공고 작성과 같은 규칙으로 기술명을 정리한 뒤 기술 개수와 각 이름의 길이를 검사한다. */
export const profileFormSchema = z.object({
  bio: z.string().trim().max(1000, '소개는 1,000자까지 입력할 수 있어요.'),
  career: z.string().trim().max(2000, '경력은 2,000자까지 입력할 수 있어요.'),
  skills: z
    .string()
    .refine((value) => parseSkills(value).length <= 20, '기술은 20개까지 입력할 수 있어요.')
    .refine(
      (value) => parseSkills(value).every((name) => name.length <= 40),
      '기술 이름은 40자 이내로 입력해 주세요.',
    )
    .transform(parseSkills),
});

/** 아직 작성하지 않은 빈칸을 허용한다. 값을 입력했다면 숫자로만 이루어졌는지와 최솟값·최댓값 범위를 검사한다. */
const optionalInteger = (min: number, max: number) =>
  z
    .string()
    .trim()
    .refine(
      (value) => value === '' || (/^\d+$/.test(value) && Number(value) >= min && Number(value) <= max),
      `${min}~${max.toLocaleString('ko-KR')} 사이의 정수를 입력해 주세요.`,
    );

/** 공통 입력 규칙에 활동별 항목을 더한다. 사업 분야가 ‘기타’이면 직접 입력란을 필수로 검사한다. */
export const profileEditorSchema = profileFormSchema
  .extend({
    companyName: z.string().trim().max(100),
    industry: z.string().trim().max(80),
    otherIndustry: z.string().trim().max(80),
    website: z.union([
      z.literal(''),
      z
        .url({ protocol: /^https$/, error: 'HTTPS 주소만 사용할 수 있어요.' })
        .startsWith('https://')
        .max(2000),
    ]),
    category: z.string().trim().max(40),
    yearsExperience: optionalInteger(0, 100),
    hourlyRate: optionalInteger(1, 1_000_000_000),
  })
  .refine((v) => v.industry !== '기타' || Boolean(v.otherIndustry), {
    path: ['otherIndustry'],
    message: '사업 분야를 입력해 주세요.',
  });
// 예를 들어 skills는 입력할 때는 쉼표로 구분한 문자열이고, 검사 후에는 transform을 거친 기술 이름 배열이다.
export type ProfileFields = z.input<typeof profileEditorSchema>;
export type ProfileValues = z.output<typeof profileEditorSchema>;

const fileTypes = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
export const acceptedTypes = fileTypes.join(',');
const fileSchema = z
  .file({ error: '파일을 선택해 주세요.' })
  .min(1, '빈 파일은 등록할 수 없어요. 다른 파일을 선택해 주세요.')
  .max(5 * 1024 * 1024, '파일은 5MB까지 등록할 수 있어요.')
  .mime(fileTypes, 'PNG, JPG, WebP, PDF 파일을 선택해 주세요.');
const httpsSchema = z
  .url({ protocol: /^https$/, error: 'https://로 시작하는 링크를 입력해 주세요.' })
  .startsWith('https://', 'https://로 시작하는 링크를 입력해 주세요.')
  .max(2000, '링크는 2,000자 이내로 입력해 주세요.');

/** 링크는 HTTPS 주소를, 파일은 크기와 형식을 검사한다. 첫 번째 오류를 현재 선택한 입력란에 연결한다. */
export const portfolioFormSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, '작업명을 입력해 주세요.')
      .max(120, '작업명은 120자 이내로 입력해 주세요.'),
    kind: z.enum(['link', 'file']),
    url: z.string().trim(),
    file: z.file().optional(),
    isPublic: z.boolean(),
  })
  .superRefine((values, ctx) => {
    const isLink = values.kind === 'link';
    // 등록 방식을 바꾸면 선택하지 않은 쪽 입력이 남아 있을 수 있다. 현재 선택한 쪽을 추가 검사하고 실패하면 폼에 오류 위치를 알려 준다.
    const result = isLink ? httpsSchema.safeParse(values.url) : fileSchema.safeParse(values.file);
    if (!result.success) {
      ctx.addIssue({
        code: 'custom',
        path: [isLink ? 'url' : 'file'],
        message: result.error.issues[0].message,
      });
    }
  });

export type PortfolioFields = z.infer<typeof portfolioFormSchema>;

/** 작업명과 공개 여부에 선택한 링크나 파일 하나만 더해 이전 입력 방식의 값이 함께 전송되지 않게 한다. */
export function buildPortfolioBody(values: PortfolioFields) {
  const body = new FormData();
  body.set('title', values.title);
  body.set('isPublic', String(values.isPublic));
  if (values.kind === 'link') body.set('url', values.url);
  if (values.kind === 'file' && values.file) body.set('file', values.file);
  return body;
}
