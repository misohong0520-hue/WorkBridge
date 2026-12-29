/*
 * modules/projects 폴더는 공고 작성과 게시, 모집 일정 관리, 검색·조회와 마감 처리를 담당한다.
 * 이 파일은 DB 시각으로 실제 모집 상태를 판단하고, 검색·게시·지원에서 시작일과 마감 시각을 같은 기준으로 비교한다.
 */

import type { Prisma, Project } from '../../generated/prisma/client.js';
import { AppError } from '../../middleware/error.middleware.js';
import { type ProjectQuery, startOfKoreanDay } from './project.schema.js';

type Recruitment = Pick<Project, 'status' | 'deadline'> & { startsAt?: Date | null };

/** PostgreSQL에서 이 쿼리가 실행되는 순간의 시각을 읽어 잠금을 기다린 시간까지 모집 기한 판단에 반영한다. */
export async function databaseNow(tx: Prisma.TransactionClient) {
  const [clock] = await tx.$queryRaw<Array<{ now: Date }>>`SELECT clock_timestamp() AS now`;
  return clock!.now;
}

/** 예약·모집 중 공고는 시작 시각부터 모집 중으로, 마감 시각부터 마감으로 본다. 나머지 상태는 저장된 값을 유지한다. */
export function effectiveStatus(project: Recruitment, now: Date) {
  if (project.status !== 'SCHEDULED' && project.status !== 'OPEN') return project.status;
  // 예정된 게시 작업이 늦어져 시작과 마감이 모두 지난 경우에는 마감이 우선이다.
  if (project.deadline <= now) return 'CLOSED';
  if (project.status === 'SCHEDULED' && project.startsAt && project.startsAt > now) return 'SCHEDULED';
  return 'OPEN';
}

/** 잠근 예약 공고의 모집이 시작됐다면 한 번만 게시한다. 정기 작업과 직접 의뢰 발송은 같은 게시 버전을 사용한다. */
export async function activateScheduledProject(
  tx: Prisma.TransactionClient,
  project: Project,
  now: Date,
) {
  if (project.status !== 'SCHEDULED' || effectiveStatus(project, now) !== 'OPEN') return project.version;
  const opened = await tx.project.update({
    where: { id: project.id },
    data: { status: 'OPEN', version: { increment: 1 } },
    select: { version: true },
  });
  return opened.version;
}

/** 시작일을 지정했다면 마감 시각이 그보다 뒤여야 한다. 두 시각이 같아 모집 기간이 없는 경우도 거부한다. */
export function validateSchedule(input: { startsAt?: Date | null; deadline: Date }) {
  if (input.startsAt && input.startsAt >= input.deadline)
    throw new AppError(400, '지원 마감은 모집 시작 이후여야 합니다.', 'INVALID_SCHEDULE');
}

/** 시작 시각이 미래인 경우만 예약으로 분류한다. 시작일을 생략했거나 이미 시작 시각이 되었다면 즉시 모집한다. */
export function publishStatus(startsAt: Date | null, now: Date) {
  return startsAt && startsAt > now ? 'SCHEDULED' : 'OPEN';
}

/**
 * 검색할 모집 상태에 맞춰 저장된 상태와 시작·마감 시각을 함께 비교하는 조건을 만든다. 전체 목록에서는 초안을 제외한다.
 * 매분 수행하는 전환 작업이 지연돼도 상태 필터와 상세 화면은 같은 기준으로 판단한다.
 */
export function recruitmentFilter(status: ProjectQuery['status'], now: Date): Prisma.ProjectWhereInput {
  switch (status) {
    case 'OPEN':
      return {
        deadline: { gt: now },
        OR: [{ status: 'OPEN' }, { status: 'SCHEDULED', startsAt: { lte: now } }],
      };
    case 'SCHEDULED':
      return { status: 'SCHEDULED', startsAt: { gt: now }, deadline: { gt: now } };
    case 'CLOSED':
      return {
        OR: [{ status: 'CLOSED' }, { status: { in: ['OPEN', 'SCHEDULED'] }, deadline: { lte: now } }],
      };
    case 'ALL':
      return { status: { not: 'DRAFT' } };
    default:
      return { status };
  }
}

/** 한국 시각으로 시작일 자정부터 종료일 하루가 끝날 때까지를 포함한다. 입력하지 않은 쪽에는 범위 제한을 두지 않는다. */
export function deadlineFilter({
  deadlineFrom,
  deadlineTo,
}: Pick<ProjectQuery, 'deadlineFrom' | 'deadlineTo'>): Prisma.ProjectWhereInput {
  if (!deadlineFrom && !deadlineTo) return {};
  return {
    deadline: {
      gte: deadlineFrom ? startOfKoreanDay(deadlineFrom) : undefined,
      // 하루는 86,400,000밀리초다. 종료일 다음 날 자정 미만(lt)으로 검색하면 종료일 밤의 마지막 순간까지 포함된다.
      lt: deadlineTo ? new Date(startOfKoreanDay(deadlineTo).getTime() + 86_400_000) : undefined,
    },
  };
}
