/*
 * modules/applications 폴더는 공고별 지원서 접수와 의뢰인의 선정·거절을 담당한다.
 * 이 파일은 지원 결정을 내리기 전에 공고를 잠그고, 거절 사유와 알림 대상을 구분한다.
 */

import type { Prisma, Project } from '../../generated/prisma/client.js';
import { AppError } from '../../middleware/error.middleware.js';
import type { NotificationInput } from '../notifications/notification.service.js';
import { assertOpen, assertOwner, lockProject } from '../projects/project.lock.js';

type RejectedApplication = { id: string; freelancerId: string };

/**
 * 지원서가 속한 공고를 잠근 뒤 소유자와 모집 기간을 확인한다.
 * 잠금을 기다리는 동안 다른 요청이 처리했을 수 있어 대기 상태를 다시 읽고, 이미 결정된 지원서는 409로 거절한다.
 */
export async function lockPendingApplication(tx: Prisma.TransactionClient, ownerId: string, id: string) {
  const reference = await tx.application.findUnique({ where: { id }, select: { projectId: true } });
  if (!reference) throw new AppError(404, '지원서를 찾을 수 없습니다.', 'APPLICATION_NOT_FOUND');

  const { project, now } = await lockProject(tx, reference.projectId);
  assertOwner(project, ownerId);
  assertOpen(project, now);

  const application = await tx.application.findFirst({ where: { id, projectId: project.id } });
  if (!application || application.status !== 'PENDING') {
    throw new AppError(409, '이미 처리된 지원서입니다.', 'APPLICATION_RESOLVED');
  }
  return { project, application };
}

/** 지원자에게 보낼 결과 안내를 만든다. 거절 후 마감 알림도 받을 수 있도록 사건별로 다른 키를 붙인다. */
export function rejectionNotice(
  application: RejectedApplication,
  projectTitle: string,
  reason: string,
  closed = false,
): NotificationInput {
  return {
    recipientId: application.freelancerId,
    type: closed ? 'PROJECT_CLOSED' : 'APPLICATION_REJECTED',
    title: closed ? '프로젝트 모집이 마감되었습니다.' : '지원 결과가 도착했습니다.',
    message: projectTitle + ' · ' + reason,
    link: '/me/applications',
    eventKey: (closed ? 'closed-application:' : 'rejected:') + application.id,
  };
}

/**
 * 대기 중인 지원서에만 거절 사유를 저장하고 발송할 알림 목록을 반환한다.
 * 선정 때는 방금 거절된 사람만, 모집 마감 때는 기존 거절자를 포함한 전체 지원자가 안내를 받는다.
 */
export async function rejectRemaining(
  tx: Prisma.TransactionClient,
  project: Pick<Project, 'id' | 'title'>,
  reason: string,
  closed = false,
) {
  // 이미 수락한 지원서와 이전에 거절한 지원서는 대상에서 제외한다.
  const rejected = await tx.application.updateManyAndReturn({
    where: { projectId: project.id, status: 'PENDING' },
    data: { status: 'REJECTED', rejectionReason: reason },
    select: { id: true, freelancerId: true },
  });
  // 마감 알림은 이미 거절된 사람도 받아야 하므로, 이때만 방금 변경한 목록보다 넓게 조회한다.
  const recipients = closed
    ? await tx.application.findMany({
        where: { projectId: project.id },
        select: { id: true, freelancerId: true },
      })
    : rejected;
  return recipients.map((application) => rejectionNotice(application, project.title, reason, closed));
}
