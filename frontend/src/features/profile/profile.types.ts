/*
 * features/profile 폴더는 공개 프로필 조회와 내 정보 편집에 쓰는 데이터 형식, 입력 검증과 API 요청을 관리한다.
 * 이 파일은 OpenAPI 응답에서 목록·상세·작업·후기 타입을 가져오고 검색 조건의 모양을 정한다.
 */

import type { components } from '@/generated/api';

export type PortfolioItem = components['schemas']['PortfolioItem'];
// 계정과 활동을 정하는 필드는 편집할 프로필 데이터에서 제외한다.
export type ProfileData = Omit<components['schemas']['Profile'], 'userId' | 'role'>;
// 타입에서 배열 뒤에 [number]를 붙이면 한 항목의 타입을 얻는다. 목록 카드에는 회원 한 명의 요약만 필요하다.
export type FreelancerSummary = components['schemas']['FreelancerPage']['items'][number];
export type Freelancer = components['schemas']['Freelancer'];
export type FreelancerReview = Freelancer['reviewsReceived'][number];

export type FreelancerFilters = { search: string; skill: string; page: number };
