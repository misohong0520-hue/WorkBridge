/*
 * modules/projects 폴더는 공고 작성과 게시, 모집 일정 관리, 검색·조회와 마감 처리를 담당한다.
 * 이 파일은 소유권과 모집 상태, 지원 이력에 따라 초안 생성·수정·게시·삭제를 처리하고 변경한 공고의 버전을 올린다.
 */

import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { requireCompleteProfile } from '../profile/profile.requirements.js';
import { assertOpen, assertOwner, assertPublishable, lockProject } from './project.lock.js';
import { presentProject, projectFields } from './project.query.js';
import { effectiveStatus, publishStatus, validateSchedule } from './project.schedule.js';
import type { ProjectInput, ProjectUpdate } from './project.schema.js';

/** 시작일과 마감일의 순서를 확인한 뒤 로그인한 회원을 소유자로 지정해 초안을 저장한다. */
export function createProject(ownerId: string, input: ProjectInput) {
  validateSchedule(input);
  return withActor(ownerId, async (tx) => {
    const row = await tx.project.create({
      data: { ...input, ownerId },
      select: projectFields(ownerId),
    });
    return presentProject(row, ownerId);
  });
}

/** 잠근 공고의 소유자와 요청에 포함된 버전을 검사한다. 모집 단계와 지원 이력에 따라 변경할 수 있는 조건만 반영한다. */
export function updateProject(ownerId: string, id: string, input: ProjectUpdate) {
  return withActor(ownerId, async (tx) => {
    const { project, now } = await lockProject(tx, id);
    assertOwner(project, ownerId);
    const { version, ...changes } = input;
    if (version !== undefined && version !== project.version) {
      throw new AppError(
        409,
        '공고가 변경되었습니다. 최신 내용을 다시 확인해 주세요.',
        'VERSION_CONFLICT',
      );
    }
    // 일부 항목만 수정해도 전체 일정이 유효해야 하므로 기존 값에 변경 사항을 합쳐 검사한다.
    const nextProject = { ...project, ...changes };
    validateSchedule(nextProject);
    const status = effectiveStatus(project, now);
    if (status !== 'DRAFT') {
      if (status !== 'SCHEDULED') assertOpen(project, now);
      if (status === 'OPEN' && nextProject.startsAt?.getTime() !== project.startsAt?.getTime())
        throw new AppError(409, '모집이 시작된 공고는 시작일을 변경할 수 없습니다.', 'ALREADY_OPEN');
      const budgetChanged = changes.budget !== undefined && changes.budget !== project.budget;
      // Date 객체 두 개는 같은 시각을 담고 있어도 서로 다른 객체다. getTime()으로 밀리초 값을 비교해 실제 변경만 찾는다.
      const deadlineChanged =
        changes.deadline !== undefined && changes.deadline.getTime() !== project.deadline.getTime();
      // 지원과 동일한 공고 잠금을 획득한 후 검사한다. 거절한 지원서도 조건을 고정한다.
      if (
        (budgetChanged || deadlineChanged) &&
        (await tx.application.findFirst({ where: { projectId: id }, select: { id: true } }))
      ) {
        throw new AppError(409, '첫 지원 이후에는 예산과 마감일을 변경할 수 없습니다.', 'TERMS_LOCKED');
      }
      assertPublishable(nextProject, now);
    }
    // 초안은 수정해도 공개되지 않는다. 이미 게시한 공고만 변경된 시작일에 맞춰 모집 상태를 다시 정한다.
    const row = await tx.project.update({
      where: { id },
      data: {
        ...changes,
        status: status === 'DRAFT' ? 'DRAFT' : publishStatus(nextProject.startsAt, now),
        version: { increment: 1 },
      },
      select: projectFields(ownerId),
    });
    return presentProject(row, ownerId);
  });
}

/** 본인 초안의 예산·모집 기간과 의뢰인 프로필을 확인하고, 시작일에 따라 즉시 모집하거나 예약한다. */
export function publishProject(ownerId: string, id: string) {
  return withActor(ownerId, async (tx) => {
    const { project, now } = await lockProject(tx, id);
    assertOwner(project, ownerId);
    if (project.status !== 'DRAFT') throw new AppError(409, '초안만 게시할 수 있습니다.', 'NOT_DRAFT');
    assertPublishable(project, now);
    await requireCompleteProfile(tx, ownerId, 'CLIENT');
    const row = await tx.project.update({
      where: { id },
      data: { status: publishStatus(project.startsAt, now), version: { increment: 1 } },
      select: projectFields(ownerId),
    });
    return presentProject(row, ownerId);
  });
}

/** 지원 이력이 없고 거래가 시작되지 않은 본인 공고만 삭제할 수 있다. 관련 기록을 보존하기 위해 삭제 시각을 남기고 공고 ID를 반환한다. */
export function deleteProject(ownerId: string, id: string) {
  return withActor(ownerId, async (tx) => {
    const { project, now } = await lockProject(tx, id);
    assertOwner(project, ownerId);
    const applications = await tx.application.count({ where: { projectId: id } });
    if (applications > 0)
      throw new AppError(409, '지원 이력이 있습니다. 모집을 마감해 주세요.', 'HAS_APPLICATIONS');
    if (!['DRAFT', 'SCHEDULED', 'OPEN', 'CLOSED'].includes(project.status))
      throw new AppError(409, '거래가 진행된 프로젝트는 삭제할 수 없습니다.', 'TRADE_EXISTS');
    // 공고 행은 남기고 삭제 시각을 기록하는 방식을 소프트 삭제라고 한다. 목록과 상세는 deletedAt이 비어 있는 공고만 보여 준다.
    return tx.project.update({
      where: { id },
      data: { deletedAt: now, version: { increment: 1 } },
      select: { id: true },
    });
  });
}
