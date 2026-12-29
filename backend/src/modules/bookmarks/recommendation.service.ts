/*
 * modules/bookmarks 폴더는 회원이 저장한 공고와 개인별·공고별 추천 목록을 관리한다.
 * 이 파일은 추천 후보의 분야·기술·경력·예산을 비교해 순위를 매기고 각 공고에 추천 이유를 붙인다.
 */

import { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../middleware/error.middleware.js';
import { marketClientPrefix, marketProjectId } from '../practice-trades/practice.schema.js';
import { presentPublic, projectFields, readAs } from '../projects/project.query.js';
import { databaseNow, recruitmentFilter } from '../projects/project.schedule.js';

type MatchRow = {
  id: string;
  overlap: number;
  same: boolean;
  experience: boolean | null;
  affordable: boolean | null;
};

/** 후보의 점수에 기여한 조건만 문구로 바꾼다. 일치하는 조건이 없으면 최신 공고라는 안내를 대신 쓴다. */
function explain({ overlap, same, experience, affordable }: MatchRow) {
  const reasons: string[] = [];
  if (same) reasons.push('같은 분야');
  if (overlap > 0) reasons.push('기술 ' + overlap + '개 일치');
  if (experience) reasons.push('경력 조건 충족');
  if (affordable) reasons.push('예상 투입 시간 기준 단가 충족');
  return reasons.length ? reasons : ['최근 등록한 공고'];
}

/** 상세 화면은 기준 공고와 같은 종류만, 마켓 계정은 마켓 공고만 추천한다. 일반 회원의 개인 추천에는 두 종류를 함께 넣는다. */
function recommendationScope(userId: string, referenceOwnerId?: string) {
  if (referenceOwnerId !== undefined) {
    return Prisma.sql`(p.owner_id LIKE 'wb-market-%') = ${referenceOwnerId.startsWith('wb-market-')}`;
  }
  if (userId.startsWith('wb-market-')) return Prisma.sql`p.owner_id LIKE 'wb-market-%'`;

  // 마켓 공고의 개인 지원은 일반 지원서가 아니라 회원별 거래에 저장된다.
  // 같은 공고에 다른 회원이 지원해도 내 추천에서는 사라지지 않도록 내 지원 기록만 확인한다.
  return Prisma.sql`(
    (p.owner_id NOT LIKE 'wb-market-%' AND p.id NOT LIKE 'wb-market-%')
    OR (
      p.owner_id LIKE ${marketClientPrefix + '%'} AND p.id ~ ${marketProjectId.source}
      AND NOT EXISTS (
        SELECT FROM practice_trades t
        WHERE t.user_id = ${userId} AND t.kind = 'APPLY' AND t.target_id = p.id
      )
    )
  )`;
}

/**
 * 기준 공고와 분야나 기술이 겹치는 공고는 최대 3건, 개인 프로필 기반 추천은 최대 10건을 고른다.
 * 본인 공고와 이미 지원한 건을 제외하고 조건별 가점을 합산한다. 동점이면 최근 등록한 순서가 우선이다.
 */
async function rank(tx: Prisma.TransactionClient, now: Date, userId?: string, projectId?: string) {
  // 상세는 기존 공고의 분야·기술, 개인 추천은 본인 프로필과 예산 적합도를 기준으로 한다.
  const reference = projectId
    ? await tx.project.findFirst({
        where: { id: projectId, deletedAt: null, status: { not: 'DRAFT' } },
        select: { ownerId: true, category: true, skills: true },
      })
    : null;
  if (projectId && !reference) throw new AppError(404, '공개된 프로젝트를 찾을 수 없습니다.');
  const profile = reference
    ? null
    : await tx.profile.findFirst({
        where: { userId },
        select: { category: true, skills: true, yearsExperience: true, hourlyRate: true },
      });
  if (!reference && !profile) throw new AppError(403, '추천을 받으려면 먼저 프로필을 등록해 주세요.');
  // 비회원도 상세 추천은 볼 수 있다. 빈 문자열은 어떤 회원의 공고나 지원서와도 일치하지 않는다.
  const viewerId = userId ?? '';
  const skills = reference?.skills ?? profile?.skills ?? [];
  const category = reference?.category ?? profile?.category ?? '';
  const years = profile?.yearsExperience ?? null;
  const rate = profile?.hourlyRate ?? null;
  // 1시간 요율과 총예산은 직접 비교하지 않는다. 양쪽 조건이 있는 항목만 가점으로 반영한다.
  // INTERSECT로 양쪽에 공통인 기술을 대소문자 구분 없이 한 번씩 센다.
  // 같은 분야는 4점, 공통 기술은 개당 3점씩 최대 12점, 경력과 예산은 조건을 만족할 때 각각 2점이다.
  // 경력이나 예상 비용을 비교할 수 없으면 SQL의 COALESCE가 해당 가점을 0으로 바꾼다.
  return tx.$queryRaw<MatchRow[]>`
    WITH candidates AS (
      SELECT p.id,p.created_at,lower(p.category)=lower(${category}) AS same,
        cardinality(ARRAY(
          SELECT lower(skill) FROM unnest(p.skills) AS skill
          INTERSECT SELECT lower(skill) FROM unnest(${skills}::text[]) AS skill
        )) AS overlap,
        p.min_experience_years <= ${years}::int AS experience,
        ${rate}::bigint * p.estimated_hours <= p.budget AS affordable
      FROM projects p
      WHERE p.deleted_at IS NULL AND p.id <> ${projectId ?? ''} AND p.deadline>${now}
        AND (p.status='OPEN' OR (p.status='SCHEDULED' AND p.starts_at<=${now}))
        AND p.owner_id<>${viewerId}
        AND ${recommendationScope(viewerId, reference?.ownerId)}
        AND NOT EXISTS (SELECT FROM applications a WHERE a.project_id=p.id AND a.freelancer_id=${viewerId})
    )
    SELECT * FROM candidates
    WHERE ${!projectId} OR same OR overlap>0
    ORDER BY (4*same::int+3*LEAST(overlap,4)+2*COALESCE(experience::int,0)+2*COALESCE(affordable::int,0)) DESC,
      created_at DESC,id DESC LIMIT ${projectId ? 3 : 10}
  `;
}

/** 회원 ID나 기준 공고 ID 중 하나가 필요하다. 추천 순위에 든 공고를 다시 조회해 현재 모집 중인 건만 돌려준다. */
export function getRecommendations(userId?: string, projectId?: string) {
  if (!userId && !projectId) throw new AppError(401, '로그인이 필요합니다.');
  return readAs(userId, async (tx) => {
    const now = await databaseNow(tx);
    const matches = await rank(tx, now, userId, projectId);
    if (!matches.length) return [];
    const records = await tx.project.findMany({
      where: {
        id: { in: matches.map((m) => m.id) },
        deletedAt: null,
        ...recruitmentFilter('OPEN', now),
      },
      select: projectFields(userId),
    });
    const rows = await presentPublic(tx, records, now, userId);
    // ID 목록으로 조회한 결과는 점수 순서를 보장하지 않는다. 후보 순서대로 다시 연결하며 빠진 공고는 건너뛴다.
    const items = new Map(rows.map((row) => [row.id, row]));
    return matches.flatMap((match) => {
      const row = items.get(match.id);
      return row ? [{ ...row, recommendationReasons: explain(match) }] : [];
    });
  });
}
