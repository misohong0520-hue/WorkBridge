/*
 * features/profile 폴더는 공개 프로필 조회와 내 정보 편집에 쓰는 데이터 형식, 입력 검증과 API 요청을 관리한다.
 * 이 파일은 프리랜서 공개 정보 조회와 로그인한 회원의 프로필·포트폴리오 변경 요청을 보낸다.
 */

import { api } from '@/lib/api';

import { buildPortfolioBody, type PortfolioFields } from './profile.schema';
import type {
  Freelancer,
  FreelancerFilters,
  FreelancerSummary,
  PortfolioItem,
  ProfileData,
} from './profile.types';

export const PAGE_SIZE = 12;

/** 검색어, 기술과 페이지를 쿼리 문자열에 담아 해당 페이지의 회원 요약과 전체 검색 건수를 받는다. */
export function getFreelancers(filters: FreelancerFilters, signal: AbortSignal) {
  const params = new URLSearchParams({
    search: filters.search,
    skill: filters.skill,
    page: String(filters.page),
    pageSize: String(PAGE_SIZE),
  });
  return api<{ items: FreelancerSummary[]; total: number }>(`/freelancers?${params}`, { signal });
}

/** 회원 ID를 하나의 경로 구간으로 인코딩해 공개 프로필과 받은 후기를 요청한다. */
export function getFreelancer(id: string) {
  return api<Freelancer>(`/freelancers/${encodeURIComponent(id)}`);
}

/** 편집한 항목만 내 프로필에 반영하도록 PATCH 요청을 보내고 저장된 프로필을 받는다. */
export function updateProfile(profile: Partial<ProfileData>) {
  return api<ProfileData>('/me/profile', { method: 'PATCH', body: JSON.stringify(profile) });
}

/** 등록 방식에 맞게 링크 또는 파일을 담은 폼 데이터를 전송해 새 포트폴리오 항목을 받는다. */
export function addPortfolio(values: PortfolioFields) {
  return api<PortfolioItem>('/me/portfolio', { method: 'POST', body: buildPortfolioBody(values) });
}

/** 작업 ID로 변경 대상을 지정하고 요청 본문에는 공개 여부만 보낸다. */
export function changeVisibility({ id, isPublic }: Pick<PortfolioItem, 'id' | 'isPublic'>) {
  return api<PortfolioItem>(`/me/portfolio/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ isPublic }),
  });
}
