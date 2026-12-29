/*
 * features/profile 폴더는 공개 프로필 조회와 내 정보 편집에 쓰는 데이터 형식, 입력 검증과 API 요청을 관리한다.
 * 이 파일은 서버의 프로필과 편집 폼 사이에서 숫자, 기술 목록, 직접 입력한 사업 분야를 변환한다.
 */

import type { ActivityRole } from '@/features/auth/roles';

import type { ProfileFields, ProfileValues } from './profile.schema';
import type { ProfileData } from './profile.types';

export const industries = [
  'IT·소프트웨어',
  '유통·커머스',
  '제조',
  '교육',
  '금융',
  '의료·건강',
  '문화·콘텐츠',
  '공공·비영리',
];

/** 기술 목록과 숫자를 입력란에 맞는 문자열로 바꾼다. 선택지에 없는 사업 분야는 ‘기타’와 직접 입력값으로 나눈다. */
export function toFields(profile: ProfileData): ProfileFields {
  const { bio, career, skills, category, yearsExperience, hourlyRate, companyName, industry, website } =
    profile;
  const otherIndustry = industry && !industries.includes(industry) ? industry : '';
  return {
    bio,
    career,
    skills: skills.join(', '),
    companyName: companyName ?? '',
    industry: otherIndustry ? '기타' : (industry ?? ''),
    otherIndustry,
    website: website ?? '',
    category: category ?? '',
    yearsExperience: yearsExperience?.toString() ?? '',
    hourlyRate: hourlyRate?.toString() ?? '',
  };
}

export type ProfileSection = ActivityRole | 'BOTH';

/** 공통 소개와 편집 대상 활동의 항목만 저장 요청에 담아 화면에 없던 다른 활동의 값을 덮어쓰지 않도록 한다. */
export function profilePayload(values: ProfileValues, section: ProfileSection): Partial<ProfileData> {
  const {
    bio,
    companyName,
    industry,
    otherIndustry,
    website,
    skills,
    career,
    category,
    yearsExperience,
    hourlyRate,
  } = values;
  const client = {
    companyName: companyName || null,
    industry: industry === '기타' ? otherIndustry : industry || null,
    website: website || null,
  };
  const freelancer = {
    career,
    skills,
    category: category || null,
    // 빈칸만 미입력으로 처리해 신입이 입력한 경력 0년을 보존한다.
    yearsExperience: yearsExperience === '' ? null : Number(yearsExperience),
    hourlyRate: hourlyRate === '' ? null : Number(hourlyRate),
  };
  return {
    bio,
    // 조건이 참일 때만 ...으로 묶음의 속성을 펼쳐 넣는다. BOTH이면 두 조건이 모두 참이라 양쪽을 한 번에 저장한다.
    ...(section !== 'FREELANCER' && client),
    ...(section !== 'CLIENT' && freelancer),
  };
}
