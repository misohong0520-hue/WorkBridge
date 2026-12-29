/*
 * modules/bookmarks 폴더는 회원이 저장한 공고와 개인별·공고별 추천 목록을 관리한다.
 * 이 파일은 회원과 공고의 조합으로 북마크를 저장·해제하고 삭제된 공고나 초안을 목록에서 제외한다.
 */

import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { presentPublic, projectFields } from '../projects/project.query.js';
import { databaseNow } from '../projects/project.schedule.js';

/** 본인 공고나 공개되지 않은 초안은 저장할 수 없다. 이미 등록된 조합이면 중복 행을 만들지 않고 성공으로 답한다. */
export function saveBookmark(userId: string, projectId: string) {
  return withActor(userId, async (tx) => {
    const project = await tx.project.findFirst({
      where: { id: projectId, deletedAt: null, status: { not: 'DRAFT' } },
      select: { id: true, ownerId: true },
    });
    if (!project) throw new AppError(404, '프로젝트를 찾을 수 없습니다.', 'PROJECT_NOT_FOUND');
    if (project.ownerId === userId)
      throw new AppError(403, '본인 공고는 내 프로젝트에서 확인해 주세요.');
    // 저장 버튼을 연달아 눌러도 같은 회원과 공고의 조합은 한 번만 남긴다. 두 번째 요청도 화면에는 저장 완료로 표시한다.
    await tx.bookmark.createMany({ data: [{ userId, projectId }], skipDuplicates: true });
    return { isBookmarked: true };
  });
}

/** 삭제되지 않은 공고에서 본인 북마크만 지운다. 이미 해제한 경우에도 같은 해제 상태를 돌려준다. */
export function deleteBookmark(userId: string, projectId: string) {
  return withActor(userId, async (tx) => {
    await tx.bookmark.deleteMany({ where: { userId, projectId, project: { deletedAt: null } } });
    return { isBookmarked: false };
  });
}

/** 최근 저장한 공고부터 읽고, DB의 현재 시각과 조회자 정보를 반영해 공개 공고 목록과 같은 형식으로 반환한다. */
export function getBookmarks(userId: string) {
  return withActor(userId, async (tx) => {
    const bookmarks = await tx.bookmark.findMany({
      where: { userId, project: { deletedAt: null, status: { not: 'DRAFT' } } },
      select: { project: { select: projectFields(userId) } },
      orderBy: [{ createdAt: 'desc' }, { projectId: 'desc' }],
    });
    return presentPublic(
      tx,
      bookmarks.map(({ project }) => project),
      await databaseNow(tx),
      userId,
    );
  });
}
