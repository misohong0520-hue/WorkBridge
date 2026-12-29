/*
 * modules/projects 폴더는 공고 작성과 게시, 모집 일정 관리, 검색·조회와 마감 처리를 담당한다.
 * 이 파일은 의뢰인의 수동 마감과 정기 작업의 예약 게시·자동 마감을 처리하고 마감 안내를 보낼 대상을 정한다.
 */

import cron from 'node-cron';

import { prisma, withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { emitCreated } from '../../realtime/notification.socket.js';
import { rejectRemaining } from '../applications/application.decision.js';
import { notify } from '../notifications/notification.service.js';
import { assertOwner, lockProject } from './project.lock.js';
import { presentProject, projectFields } from './project.query.js';
import { databaseNow, effectiveStatus } from './project.schedule.js';

/** 공고를 잠그고 소유자와 현재 상태를 다시 확인한다. 마감하는 경우 지원서 처리, 공고 상태 변경, 알림 저장을 한 번에 확정한다. */
export async function closeProject(ownerId: string, id: string, expiredOnly = false) {
  const result = await withActor(ownerId, async (tx) => {
    const { project, now } = await lockProject(tx, id);
    assertOwner(project, ownerId);
    const waiting = project.status === 'SCHEDULED';
    // 정기 작업이 예약 공고를 발견하면 시작 시각을 확인한다. 모집 기간 안이면 공개 상태로 바꾸고, 이미 기한이 지났으면 바로 마감한다.
    if (expiredOnly && waiting && project.deadline > now) {
      if (effectiveStatus(project, now) === 'OPEN')
        await tx.project.update({ where: { id }, data: { status: 'OPEN', version: { increment: 1 } } });
      return null;
    }
    // 직접 마감할 때는 기한이 남아도 닫을 수 있다. 자동 작업은 처음 조회한 뒤 기한이 연장됐다면 건너뛴다.
    if (expiredOnly && ((!waiting && project.status !== 'OPEN') || project.deadline > now)) return null;
    if (project.status !== 'OPEN' && !waiting)
      throw new AppError(409, '모집 중인 공고만 마감할 수 있습니다.', 'NOT_OPEN');

    // 아직 결정하지 않은 지원서만 거절한다. 이미 거절한 지원자도 마감 안내를 받을 수 있도록 알림 대상을 따로 모은다.
    const notices = await rejectRemaining(tx, project, '지원자 선정 없이 모집이 마감되었습니다.', true);
    const closed = await tx.project.update({
      where: { id },
      data: { status: 'CLOSED', version: { increment: 1 } },
      select: projectFields(ownerId),
    });
    const notifications = await notify(tx, [
      ...notices,
      {
        recipientId: ownerId,
        type: 'PROJECT_CLOSED',
        title: '프로젝트 모집이 마감되었습니다.',
        message: project.title,
        link: '/projects/' + id,
        eventKey: 'closed:' + id,
      },
    ]);
    return { closed, notifications };
  });
  if (!result) return null;
  // 알림 저장이 확정된 뒤 소켓으로 전송해 수신자가 곧바로 목록에서 확인할 수 있게 한다.
  emitCreated(result.notifications);
  return presentProject(result.closed, ownerId);
}

/** 모집 기한이 지난 공고와 시작할 때가 된 예약 공고를 한 번에 최대 100건 조회한다. 한 건이 실패해도 다음 공고 처리를 이어 간다. */
export async function closeExpiredProjects() {
  const now = await databaseNow(prisma);
  const due = await prisma.project.findMany({
    where: {
      deletedAt: null,
      OR: [
        { status: 'OPEN', deadline: { lte: now } },
        { status: 'SCHEDULED', startsAt: { lte: now } },
      ],
    },
    select: { id: true, ownerId: true },
    orderBy: [{ deadline: 'asc' }, { id: 'asc' }],
    take: 100,
  });
  for (const { ownerId, id } of due) {
    try {
      await closeProject(ownerId, id, true);
    } catch {
      console.warn('프로젝트 자동 마감을 다음 실행에 재시도합니다.', id);
    }
  }
}

/** 서버 시작 시 한 번 실행한 뒤 매분 예약 게시와 마감을 확인한다. 호출자가 서버 종료 시 작업을 해제할 수 있도록 정리 함수를 반환한다. */
export function startDeadlineJob() {
  // noOverlap은 이전 예약 작업이 끝나지 않았을 때 다음 주기의 실행이 겹치지 않게 한다.
  const task = cron.schedule('* * * * *', closeExpiredProjects, { noOverlap: true });
  void task.execute().catch(() => console.warn('마감 공고를 조회하지 못했습니다.'));
  // 이 함수 자체를 반환하므로 지금 타이머를 멈추지 않는다. 서버를 종료할 때 호출자가 실행한다.
  return () => {
    void task.destroy();
  };
}
