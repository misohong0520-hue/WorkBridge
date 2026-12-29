/*
 * modules/profile 폴더는 회원의 기본 정보와 활동별 공개 프로필, 사진·포트폴리오를 관리하고 프리랜서 검색을 제공한다.
 * 이 파일은 프리랜서 검색 조건과 프로필·포트폴리오 입력값의 형식, 길이, 허용 범위를 정한다.
 */

import { z } from 'zod';
// 주소의 쿼리 값은 문자열로 들어오므로 page와 pageSize는 숫자로 변환한 뒤 허용 범위를 확인한다.
export const freelancerQuerySchema = z.object({
  search: z.string().trim().max(200).default(''),
  skill: z.string().trim().max(40).default(''),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(12),
});
export type FreelancerQuery = z.output<typeof freelancerQuerySchema>;
export const portfolioVisibilitySchema = z.strictObject({ isPublic: z.boolean() });
export const profileIdSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const profileFields = z.strictObject({
  bio: z.string().trim().max(1000),
  career: z.string().trim().max(2000),
  skills: z.array(z.string().trim().min(1).max(40)).max(20),
  companyName: z.string().trim().max(100).nullable(),
  industry: z.string().trim().max(80).nullable(),
  website: z
    .url({ protocol: /^https$/ })
    .startsWith('https://')
    .max(2000)
    .nullable(),
  category: z.string().trim().max(40).nullable(),
  yearsExperience: z.int().min(0).max(100).nullable(),
  hourlyRate: z.int().min(1).max(1_000_000_000).nullable(),
});
// 프로필 수정은 실제로 바꿀 항목을 하나 이상 받아야 한다. 첫 등록에서는 첫 활동만 선택하고 나머지를 나중에 채울 수 있다.
export const profileSchema = profileFields
  .partial()
  .refine((values) => Object.keys(values).length > 0, '수정할 내용을 입력해 주세요.');
export const onboardingSchema = profileFields
  .partial()
  .extend({ role: z.enum(['CLIENT', 'FREELANCER']) });
// 작업물은 기본적으로 비공개다. 파일을 보내는 폼에서는 공개 여부가 문자열로 올 수 있어 불리언으로 변환한다.
export const portfolioSchema = z.strictObject({
  title: z.string().trim().min(1).max(120),
  url: z
    .url({ protocol: /^https$/ })
    .startsWith('https://')
    .max(2000)
    .optional(),
  isPublic: z.union([z.boolean(), z.stringbool()]).default(false),
});
