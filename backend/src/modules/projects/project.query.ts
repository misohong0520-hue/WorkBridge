/*
 * modules/projects 폴더는 공고 작성과 게시, 모집 일정 관리, 검색·조회와 마감 처리를 담당한다.
 * 이 파일은 공개 목록과 상세, 내 공고에 필요한 조건을 만들고 한 시점의 공고와 지원자 수·북마크 여부·계약 ID를 조회자에 맞게 표시한다.
 */

import type { Prisma } from '../../generated/prisma/client.js';
import { prisma, withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { databaseNow, deadlineFilter, effectiveStatus, recruitmentFilter } from './project.schedule.js';
import type { ProjectQuery } from './project.schema.js';

/** 공고와 작성자 정보, 조회자 본인의 북마크, 종료되지 않은 계약 한 건과 지원서 수를 읽을 필드를 지정한다. */
export function projectFields(userId?: string) {
  return {
    id: true,
    ownerId: true,
    title: true,
    description: true,
    category: true,
    skills: true,
    budget: true,
    duration: true,
    startsAt: true,
    minExperienceYears: true,
    estimatedHours: true,
    deadline: true,
    version: true,
    status: true,
    createdAt: true,
    owner: { select: { id: true, name: true, image: true } },
    bookmarks: { where: { userId: userId ?? '' }, select: { userId: true } },
    contracts: {
      where: { endedAt: null },
      take: 1,
      select: { id: true, clientId: true, freelancerId: true },
    },
    _count: { select: { applications: true } },
  } as const;
}

type ProjectRow = Prisma.ProjectGetPayload<{ select: ReturnType<typeof projectFields> }>;

/** 중첩된 조회 결과를 지원자 수와 북마크 여부로 바꾼다. 연결된 계약의 ID는 의뢰인과 프리랜서 당사자에게만 보여 준다. */
export function presentProject(row: ProjectRow, userId?: string) {
  const { bookmarks, contracts, _count, ...project } = row;
  const [contract] = contracts;
  const isParty = contract && (contract.clientId === userId || contract.freelancerId === userId);
  return {
    ...project,
    applicationCount: _count.applications,
    isBookmarked: Boolean(userId && bookmarks.length),
    contractId: isParty ? contract.id : null,
  };
}

/** 공고 목록의 공개 지원자 수를 한 번에 집계하고, 같은 DB 시각으로 각 공고의 모집 상태를 계산해 응답에 반영한다. */
export async function presentPublic(
  tx: Prisma.TransactionClient,
  rows: ProjectRow[],
  now: Date,
  userId?: string,
) {
  if (!rows.length) return [];
  // 본인이 읽을 수 있는 지원서 수와 전체 지원자 수는 다를 수 있다. DB 함수로 본문을 노출하지 않고 총인원만 받는다.
  // 공고 10건을 보여 줄 때도 건수를 10번 따로 요청하지 않도록 모든 ID를 한 번에 보낸다.
  const ids = rows.map((row) => row.id);
  const counts = await tx.$queryRaw<{ id: string; total: number }[]>`
    SELECT id, public.wb_application_count(id) AS total FROM unnest(${ids}::text[]) AS p(id)
  `;
  const totals = new Map(counts.map(({ id, total }) => [id, total]));
  return rows.map((row) => ({
    ...presentProject(row, userId),
    status: effectiveStatus(row, now),
    applicationCount: totals.get(row.id) ?? 0,
  }));
}

/** 공개 공고에서 검색어와 일치하는 기술 이름을 찾는다. 기술 필터는 전체 이름을, 일반 검색은 이름의 일부까지 비교한다. */
async function matchSkillTags(tx: Prisma.TransactionClient, keyword: string, exact: boolean) {
  // Prisma 배열 필터가 대소문자를 구분하므로 공개 태그의 실제 표기를 찾아 비교한다.
  const tags = await tx.$queryRaw<{ tag: string }[]>`
    SELECT DISTINCT tag
    FROM projects CROSS JOIN LATERAL unnest(skills) AS s(tag)
    WHERE deleted_at IS NULL AND status <> 'DRAFT' AND CASE WHEN ${exact}
      THEN lower(tag) = lower(${keyword})
      ELSE strpos(lower(tag), lower(${keyword})) > 0 END
  `;
  return tags.map(({ tag }) => tag);
}

/** 영문 대소문자를 구분하지 않는 SQL 비교에서 %, 밑줄과 역슬래시가 패턴으로 해석되지 않도록 한다. */
function escapeSearchText(text: string) {
  return text.replace(/[\\%_]/g, '\\$&');
}

/** 삭제되지 않은 공고에 모집 상태·마감일·분야·예산·기술 조건을 적용한다. 검색어는 제목·설명·기술 중 한 곳에만 있어도 된다. */
async function projectFilter(
  tx: Prisma.TransactionClient,
  query: ProjectQuery,
  now: Date,
): Promise<Prisma.ProjectWhereInput> {
  const { search, category, skill, minBudget, maxBudget, status } = query;
  const where: Prisma.ProjectWhereInput = {
    deletedAt: null,
    AND: [recruitmentFilter(status, now), deadlineFilter(query)],
    ...(category && { category: { equals: escapeSearchText(category), mode: 'insensitive' } }),
    budget: { gte: minBudget, lte: maxBudget },
  };
  if (skill) where.skills = { hasSome: await matchSkillTags(tx, skill, true) };
  if (search) {
    // 제목·설명은 패턴 비교를 사용하지만 기술 이름은 위치를 직접 찾으므로 원래 검색어를 전달한다.
    const match = { contains: escapeSearchText(search), mode: 'insensitive' } as const;
    const tags = await matchSkillTags(tx, search, false);
    where.OR = [{ title: match }, { description: match }, { skills: { hasSome: tags } }];
  }
  return where;
}

/** 마감 임박순, 예산 높은 순, 최신순 중 하나를 선택하고 같은 값은 ID로 정렬해 페이지 사이의 순서를 일정하게 유지한다. */
function sortProjects(sort: ProjectQuery['sort']): Prisma.ProjectOrderByWithRelationInput[] {
  if (sort === 'deadline') return [{ deadline: 'asc' }, { id: 'asc' }];
  if (sort === 'budget') return [{ budget: 'desc' }, { id: 'desc' }];
  return [{ createdAt: 'desc' }, { id: 'desc' }];
}

/** 로그인한 회원은 해당 회원의 DB 권한으로, 비회원은 회원 정보 없이 한 시점의 공고와 관련 기록을 조회한다. */
export function readAs<T>(
  userId: string | undefined,
  read: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  // 목록을 읽은 뒤 다른 사람이 공고를 수정·삭제해도 전체 건수와 지원자 수는 같은 시점을 기준으로 한다.
  const options = { isolationLevel: 'RepeatableRead' } as const;
  return userId ? withActor(userId, read, options) : prisma.$transaction(read, options);
}

/** 요청한 페이지의 공고와 같은 검색 조건에 맞는 전체 건수를 조회하고 공개 목록에 필요한 정보를 붙여 반환한다. */
export function getProjects(query: ProjectQuery, userId?: string) {
  return readAs(userId, async (tx) => {
    const now = await databaseNow(tx);
    const where = await projectFilter(tx, query, now);
    const rows = await tx.project.findMany({
      where,
      select: projectFields(userId),
      orderBy: sortProjects(query.sort),
      // 페이지당 10개라면 1페이지는 0개, 2페이지는 10개를 건너뛴다. 아래 전체 건수에는 이 제한을 적용하지 않는다.
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });
    const total = await tx.project.count({ where });
    return { items: await presentPublic(tx, rows, now, userId), total };
  });
}

/** 삭제된 공고와 타인의 초안은 404로 처리한다. 열람할 수 있는 공고에는 조회 시점의 모집 상태와 지원자 수를 반영한다. */
export function getProject(id: string, userId?: string) {
  return readAs(userId, async (tx) => {
    const row = await tx.project.findUnique({
      where: { id, deletedAt: null },
      select: projectFields(userId),
    });
    if (!row || (row.status === 'DRAFT' && row.ownerId !== userId)) {
      throw new AppError(404, '프로젝트를 찾을 수 없습니다.', 'PROJECT_NOT_FOUND');
    }
    const [project] = await presentPublic(tx, [row], await databaseNow(tx), userId);
    return project!;
  });
}

/** 삭제하지 않은 본인 공고를 초안까지 포함해 최근 수정순으로 읽고, 현재 시각에 맞는 모집 상태를 표시한다. */
export function getMyProjects(ownerId: string) {
  return readAs(ownerId, async (tx) => {
    const rows = await tx.project.findMany({
      where: { ownerId, deletedAt: null },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      select: projectFields(ownerId),
    });
    const now = await databaseNow(tx);
    return rows.map((row) => ({ ...presentProject(row, ownerId), status: effectiveStatus(row, now) }));
  });
}
