/*
 * modules/profile 폴더는 회원의 기본 정보와 활동별 공개 프로필, 사진·포트폴리오를 관리하고 프리랜서 검색을 제공한다.
 * 이 파일은 이름·소개·경력·기술을 검색해 조건에 맞는 회원과 공개 작업물 수, 프리랜서로 받은 평점과 후기 수를 조회한다.
 */

import { Prisma } from '../../generated/prisma/client.js';
import { prisma } from '../../lib/prisma.js';
import type { FreelancerQuery } from './profile.schema.js';

type FreelancerSummary = {
  id: string;
  name: string;
  image: string | null;
  bio: string;
  skills: string[];
  portfolioCount: number;
  reviewCount: number;
  averageRating: number | null;
};

/**
 * 검색어는 일부만 일치해도 되고 기술 필터는 이름 전체가 일치해야 한다. 목록과 전체 건수 조회에 함께 쓸 SQL 조건을 만든다.
 * Prisma의 배열 has 필터는 대소문자를 구분한다. 기술 이름은 표기를 유지하고 검색할 때만 소문자로 비교한다.
 */
function matchingProfiles({ search, skill }: FreelancerQuery) {
  const keyword = search.toLowerCase();
  // unnest는 기술 배열을 한 항목씩 펼친다. EXISTS는 그중 조건에 맞는 기술이 하나만 있어도 해당 회원을 포함한다.
  const textFilter = keyword
    ? Prisma.sql`AND (
    strpos(lower(u.name), ${keyword}) > 0 OR strpos(lower(p.bio), ${keyword}) > 0
    OR strpos(lower(p.career), ${keyword}) > 0
    OR EXISTS (SELECT 1 FROM unnest(p.skills) AS s(value) WHERE strpos(lower(s.value), ${keyword}) > 0)
  )`
    : Prisma.empty;
  const skillFilter = skill
    ? Prisma.sql`AND EXISTS (
    SELECT 1 FROM unnest(p.skills) AS s(value) WHERE lower(s.value) = ${skill.toLowerCase()}
  )`
    : Prisma.empty;
  // 의뢰인으로 시작한 회원도 활동 분야와 기술을 모두 등록했다면 프리랜서 검색 결과에 포함한다.
  return Prisma.sql`FROM profiles p JOIN users u ON u.id = p.user_id
    WHERE (p.role = 'FREELANCER' OR (NULLIF(p.category,'') IS NOT NULL AND cardinality(p.skills)>0)) ${textFilter} ${skillFilter}`;
}

/** 이름과 회원 ID 순으로 요청한 페이지를 조회하고 같은 조건의 전체 회원 수도 반환한다. */
export async function listFreelancers(query: FreelancerQuery) {
  const matching = matchingProfiles(query);
  const skip = (query.page - 1) * query.pageSize;
  // 역할을 따로 기록하지 않던 시기의 후기는 회원의 첫 활동을 기준으로 분류한다. 공개한 작업물만 개수에 포함한다.
  const [items, counts] = await prisma.$transaction([
    prisma.$queryRaw<FreelancerSummary[]>`
      SELECT u.id, u.name, u.image, p.bio, p.skills,
        (SELECT count(*)::int FROM portfolio_items WHERE user_id = u.id AND is_public) AS "portfolioCount",
        (SELECT count(*)::int FROM reviews WHERE target_id = u.id AND COALESCE(target_role,p.role)='FREELANCER') AS "reviewCount",
        (SELECT avg(rating)::float8 FROM reviews WHERE target_id = u.id AND COALESCE(target_role,p.role)='FREELANCER') AS "averageRating"
      ${matching}
      ORDER BY u.name, u.id LIMIT ${query.pageSize} OFFSET ${skip}`,
    prisma.$queryRaw<{ total: number }[]>`SELECT count(*)::int AS total ${matching}`,
  ]);
  return { items, total: counts[0].total };
}
