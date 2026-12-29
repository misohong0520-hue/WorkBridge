/*
 * modules/estimates는 공고 작성자의 견적을 관리한다.
 * 이 파일은 삭제되지 않은 본인 공고의 이력과 상세만 읽는다. 이전 버전도 비교할 수 있게 원본을 보존한다.
 */
import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { validateStoredEstimate } from './estimate.rules.js';

const pageSize = 10;
const summary = {
  id: true,
  projectId: true,
  projectVersion: true,
  source: true,
  total: true,
  createdAt: true,
  appliedAt: true,
};

/** 공고 소유권을 확인하고 생성일과 번호의 내림차순으로 읽는다. 다른 공고의 페이지 번호는 사용할 수 없다. */
export function listEstimates(userId: string, projectId: string, cursor?: string) {
  return withActor(userId, async (tx) => {
    const project = await tx.project.findFirst({
      where: { id: projectId, ownerId: userId, deletedAt: null },
      select: { id: true },
    });
    if (!project) throw new AppError(404, '공고를 찾지 못했습니다.');
    const where = { projectId, project: { ownerId: userId, deletedAt: null } };
    if (
      cursor &&
      !(await tx.estimate.findFirst({ where: { ...where, id: cursor }, select: { id: true } }))
    )
      throw new AppError(404, '이전 견적을 찾지 못했습니다.');
    // 한 건을 더 읽어 다음 페이지가 실제로 있을 때만 이어 읽을 번호를 반환한다.
    const rows = await tx.estimate.findMany({
      where,
      select: summary,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: pageSize + 1,
      ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    });
    const estimates = rows.slice(0, pageSize);
    return { estimates, nextCursor: rows.length > pageSize ? estimates[pageSize - 1].id : null };
  });
}

/** 저장 당시의 세부 항목을 읽는다. 형식이 다른 옛 자료도 목록에서 총액과 반영일을 확인할 수 있다. */
export async function getEstimate(userId: string, id: string) {
  const row = await withActor(userId, (tx) =>
    tx.estimate.findFirst({
      where: { id, project: { ownerId: userId, deletedAt: null } },
      select: { ...summary, items: true },
    }),
  );
  if (!row) throw new AppError(404, '견적을 찾지 못했습니다.');
  return { ...row, items: validateStoredEstimate(row) };
}
