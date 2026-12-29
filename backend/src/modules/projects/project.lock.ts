/*
 * modules/projects 폴더는 공고 작성과 게시, 모집 일정 관리, 검색·조회와 마감 처리를 담당한다.
 * 이 파일은 공고 변경 전에 공통으로 사용할 행 잠금과 소유권·모집 상태·게시 가능 여부 검사를 제공한다.
 */

import type { Prisma, Project } from '../../generated/prisma/client.js';
import { AppError } from '../../middleware/error.middleware.js';
import { databaseNow, effectiveStatus, validateSchedule } from './project.schedule.js';

/**
 * DB에서 공고 행을 잠근 뒤 공고와 현재 시각을 함께 읽는다. 잠글 수 있는 대상이 없거나 이미 삭제된 공고라면 404로 처리한다.
 * 같은 공고의 지원자 수락과 모집 마감이 겹치면 먼저 잠근 요청이 끝날 때까지 다른 요청이 기다린다.
 */
export async function lockProject(tx: Prisma.TransactionClient, id: string) {
  const [lock] = await tx.$queryRaw<
    Array<{ id: string | null }>
  >`SELECT public.wb_lock_project(${id}::text) AS id`;
  if (lock?.id === null) throw new AppError(404, '프로젝트를 찾을 수 없습니다.', 'PROJECT_NOT_FOUND');
  const project = await tx.project.findUnique({ where: { id, deletedAt: null } });
  if (!project) throw new AppError(404, '프로젝트를 찾을 수 없습니다.', 'PROJECT_NOT_FOUND');
  // 대기한 시간까지 마감 판정에 포함하기 위해 트랜잭션 시작 시각 대신 실제 시각을 읽는다.
  return { project, now: await databaseNow(tx) };
}

/** 로그인한 회원과 공고를 등록한 의뢰인이 다르면 소유자 전용 작업을 403 오류로 중단한다. */
export function assertOwner(project: Pick<Project, 'ownerId'>, userId: string) {
  if (project.ownerId !== userId) {
    throw new AppError(403, '공고를 등록한 의뢰인만 처리할 수 있습니다.', 'NOT_PROJECT_OWNER');
  }
}

/** 현재 시각에 지원을 받을 수 있는지 검사한다. 아직 시작하지 않은 예약 공고와 모집이 끝난 공고는 다른 오류 코드로 구분한다. */
export function assertOpen(project: Parameters<typeof effectiveStatus>[0], now: Date) {
  const status = effectiveStatus(project, now);
  if (status === 'SCHEDULED')
    throw new AppError(409, '모집 시작일 이후에 지원할 수 있습니다.', 'NOT_STARTED');
  if (status !== 'OPEN') {
    throw new AppError(409, '모집이 끝난 프로젝트입니다.', 'PROJECT_NOT_OPEN');
  }
}

/** 모집 기간의 순서를 확인하고 예산이 1원 이상이며 마감 시각이 현재보다 뒤일 때만 게시를 허용한다. */
export function assertPublishable(
  project: Pick<Project, 'budget' | 'deadline'> & { startsAt?: Date | null },
  now: Date,
) {
  validateSchedule(project);
  if (project.budget < 1) throw new AppError(400, '예산을 1원 이상 입력해 주세요.', 'INVALID_BUDGET');
  if (project.deadline <= now)
    throw new AppError(400, '모집 마감 시각을 미래로 설정해 주세요.', 'INVALID_DEADLINE');
}
