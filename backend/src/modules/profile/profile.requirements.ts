/*
 * modules/profile 폴더는 회원의 기본 정보와 활동별 공개 프로필, 사진·포트폴리오를 관리하고 프리랜서 검색을 제공한다.
 * 이 파일은 첫 활동에 맞는 입력 항목과 역할별 공개 조건을 정하고, 게시나 지원 등 현재 행동에 필요한 프로필 정보가 있는지 확인한다.
 */

import type { z } from 'zod';

import type { Prisma, Profile, Role } from '../../generated/prisma/client.js';
import { AppError } from '../../middleware/error.middleware.js';
import type { profileSchema } from './profile.schema.js';

// 공개 프로필 조회와 후기 알림의 이동 경로가 같은 기준을 쓰도록 첫 활동과 보완한 항목을 함께 확인한다.
export const clientProfileFilter = {
  OR: [
    { role: 'CLIENT' },
    {
      companyName: { not: null },
      industry: { not: null },
      NOT: [{ companyName: '' }, { industry: '' }],
    },
  ],
} satisfies Prisma.ProfileWhereInput;

// 의뢰인으로 시작해도 분야와 기술을 등록하면 프리랜서로 활동할 수 있다.
// 프로필 공개와 직접 의뢰 대상을 같은 기준으로 찾고, 실제 수락 시에는 필수 항목을 모두 검사한다.
export const freelancerProfileFilter = {
  OR: [
    { role: 'FREELANCER' },
    { category: { not: null }, NOT: [{ category: '' }, { skills: { isEmpty: true } }] },
  ],
} satisfies Prisma.ProfileWhereInput;

type ProfileInput = z.infer<typeof profileSchema>;

/** 첫 등록은 선택한 활동의 항목만 받는다. 수정 시에는 두 활동의 정보를 함께 받을 수 있으며 중복된 기술은 첫 표기만 남긴다. */
export function prepareProfile(role: Role, input: ProfileInput, allowAllFields = false): ProfileInput {
  const disallowed =
    role === 'CLIENT'
      ? ['category', 'yearsExperience', 'hourlyRate', 'skills', 'career']
      : ['industry', 'companyName', 'website'];
  if (!allowAllFields && disallowed.some((key) => key in input))
    throw new AppError(400, '역할에 맞는 프로필 항목만 입력해 주세요.', 'PROFILE_ROLE');
  if (!input.skills) return input;
  const unique = new Map<string, string>();
  for (const skill of input.skills) {
    // 문자 형태와 대소문자, 공백, 마침표 차이는 비교할 때만 지워서 React.js와 ReactJS 같은 표기를 한 기술로 묶는다.
    const key = skill.normalize('NFKC').toLowerCase().replace(/[\s.]/g, '');
    if (!key) throw new AppError(400, '기술 이름을 확인해 주세요.');
    if (!unique.has(key)) unique.set(key, skill);
  }
  return { ...input, skills: [...unique.values()] };
}

type CheckProfile = Pick<
  Profile,
  'role' | 'bio' | 'companyName' | 'industry' | 'skills' | 'category' | 'yearsExperience' | 'hourlyRate'
>;

/** 소개와 역할별 필수 항목 중 비어 있는 필드 이름을 반환한다. 프리랜서 경력은 0년도 허용하며 포트폴리오 등록 여부를 따로 확인한다. */
export function missingProfileFields(profile: CheckProfile, hasPortfolio: boolean) {
  const missing: string[] = [];
  if (!profile.bio.trim()) missing.push('bio');
  if (profile.role === 'CLIENT') {
    if (!profile.companyName?.trim()) missing.push('companyName');
    if (!profile.industry?.trim()) missing.push('industry');
    return missing;
  }
  if (!profile.category?.trim()) missing.push('category');
  if (!profile.skills.some((skill) => skill.trim())) missing.push('skills');
  if (profile.yearsExperience === null) missing.push('yearsExperience');
  if (!profile.hourlyRate) missing.push('hourlyRate');
  if (!hasPortfolio) missing.push('portfolio');
  return missing;
}

/** 현재 활동에 필요한 항목을 같은 트랜잭션에서 검사한다. 프로필 자체가 없으면 403, 보완할 항목이 있으면 필드 목록과 409를 반환한다. */
export async function requireCompleteProfile(tx: Prisma.TransactionClient, userId: string, role: Role) {
  const profile = await tx.profile.findUnique({
    where: { userId },
    include: { _count: { select: { portfolio: true } } },
  });
  if (!profile) throw new AppError(403, '기본 프로필을 먼저 등록해 주세요.', 'FORBIDDEN');
  // 여기서 role은 지금 하려는 활동이다. 의뢰인으로 가입한 회원도 지원할 때는 프리랜서 기준으로 검사하며 가입 정보는 그대로 둔다.
  const fields = missingProfileFields({ ...profile, role }, profile._count.portfolio > 0);
  if (fields.length)
    throw new AppError(409, '필수 프로필을 먼저 작성해 주세요.', 'PROFILE_INCOMPLETE', fields);
}
