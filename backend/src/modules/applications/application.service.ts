/*
 * modules/applications 폴더는 공고별 지원서 접수와 의뢰인의 선정·거절을 담당한다.
 * 이 파일은 공고별로 지원 상태와 계약·알림을 함께 저장하고, 저장이 끝난 뒤 소켓으로 결과를 알린다.
 */

import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { emitCreated } from '../../realtime/notification.socket.js';
import { withdrawRejectedInvitation } from '../direct-invitations/invitation.withdrawal.js';
import { notify } from '../notifications/notification.service.js';
import { requireCompleteProfile } from '../profile/profile.requirements.js';
import { assertOpen, lockProject } from '../projects/project.lock.js';
import { lockPendingApplication, rejectionNotice, rejectRemaining } from './application.decision.js';
import { applicationFields, presentApplication } from './application.query.js';
import type { ApplicationInput } from './application.schema.js';

/**
 * 공고 잠금 안에서 모집 여부와 본인·중복 지원, 프로필을 확인한 뒤 지원서와 의뢰인 알림을 함께 저장한다.
 * 저장이 확정되면 새 지원 사실을 알리고 지원자가 확인할 수 있는 형태로 지원서를 반환한다.
 */
export async function submitApplication(
  freelancerId: string,
  projectId: string,
  input: ApplicationInput,
) {
  // withActor는 지원자의 권한으로 한 묶음의 DB 작업을 실행한다. 같은 tx로 저장한 지원서와 알림은 함께 확정되거나 모두 취소된다.
  const result = await withActor(freelancerId, async (tx) => {
    const { project, now } = await lockProject(tx, projectId);
    assertOpen(project, now);
    if (project.ownerId === freelancerId) throw new AppError(403, '자신의 공고에는 지원할 수 없습니다.');

    // 공개 예시 공고와 일반 회원의 실제 거래가 섞이지 않도록 공고와 지원자의 소속을 대조한다.
    const demo = project.ownerId.startsWith('wb-market-') || project.id.startsWith('wb-market-');
    if (demo !== freelancerId.startsWith('wb-market-'))
      throw new AppError(403, '공고 상세에서 다시 지원해 주세요.', 'DEMO_ONLY');

    // 한 사람이 다른 공고에도 지원할 수 있어 공고와 회원 두 ID를 짝지어 중복을 확인한다.
    const previous = await tx.application.findUnique({
      where: { projectId_freelancerId: { projectId, freelancerId } },
      select: { id: true },
    });
    if (previous) throw new AppError(409, '이미 지원한 공고입니다.', 'ALREADY_APPLIED');
    await requireCompleteProfile(tx, freelancerId, 'FREELANCER');
    const application = await tx.application.create({
      data: { ...input, projectId, freelancerId },
      select: applicationFields,
    });
    const notifications = await notify(tx, [
      {
        recipientId: project.ownerId,
        type: 'APPLICATION_SUBMITTED',
        title: '새로운 지원서가 도착했습니다.',
        message: project.title + ' · ' + application.freelancer.name + ' 님이 지원했습니다.',
        link: '/projects/' + projectId + '/applicants',
        eventKey: 'submitted:' + application.id,
      },
    ]);
    return { application, notifications };
  });
  // 실시간 알림을 먼저 보내면 의뢰인이 방금 받은 알림을 열었을 때 아직 저장되지 않은 지원서를 찾게 될 수 있다.
  emitCreated(result.notifications);
  return presentApplication(result.application);
}

/** 공고 소유자가 아직 결정되지 않은 지원서를 거절한다. 사유가 비어 있으면 기본 문구를 저장해 안내에도 쓴다. */
export async function rejectApplication(ownerId: string, id: string, reason?: string) {
  const rejectionReason = reason || '이번 프로젝트에는 선정되지 않았습니다.';
  const result = await withActor(ownerId, async (tx) => {
    // 거절 버튼을 누른 사이에 이미 선정이 끝났을 수 있다. 공고를 잠근 뒤에도 이 지원서가 아직 대기 중인지 확인한다.
    const { project } = await lockPendingApplication(tx, ownerId, id);
    const application = await tx.application.update({
      where: { id },
      data: { status: 'REJECTED', rejectionReason },
      select: applicationFields,
    });
    const notice = rejectionNotice(application, project.title, rejectionReason);
    // 같은 사람에게 먼저 보낸 직접 의뢰도 수락할 수 없으므로, 두 결과와 알림을 함께 저장한다.
    const withdrawals = await withdrawRejectedInvitation(tx, project, application.freelancerId);
    return { application, notifications: await notify(tx, [notice, ...withdrawals]) };
  });
  // 화면이 알림을 받고 바로 지원서를 다시 조회해도 새 거절 사유가 보이도록 저장이 끝난 뒤에 전송한다.
  emitCreated(result.notifications);
  return presentApplication(result.application);
}

/**
 * 한 공고에서 수락, 나머지 대기자 거절, 모집 종료, 협상용 계약 생성과 알림 기록을 한 번에 처리한다.
 * 하나라도 실패하면 함께 취소되며 성공한 요청에만 새 계약 ID를 돌려준다.
 */
export async function acceptApplication(ownerId: string, id: string) {
  const result = await withActor(ownerId, async (tx) => {
    const { project, application } = await lockPendingApplication(tx, ownerId, id);
    await tx.application.update({ where: { id }, data: { status: 'ACCEPTED' } });
    // 선정한 지원서를 대기 목록에서 먼저 빼야 나머지 지원자만 일괄 거절된다.
    const rejections = await rejectRemaining(tx, project, '다른 지원자가 선정되었습니다.');
    await tx.project.update({
      where: { id: project.id },
      data: { status: 'MATCHED', version: { increment: 1 } },
    });
    // 선정 직후에는 협상할 두 사람과 원본 지원서만 연결한다. 실제 계약 금액과 서명은 이후 합의를 거쳐 채운다.
    const contract = await tx.contract.create({
      data: {
        projectId: project.id,
        applicationId: id,
        clientId: ownerId,
        freelancerId: application.freelancerId,
      },
    });
    const notifications = await notify(tx, [
      {
        recipientId: application.freelancerId,
        type: 'APPLICATION_ACCEPTED',
        title: '지원한 프로젝트에 선정되었습니다.',
        message: project.title + ' · 계약 조건을 협의해 주세요.',
        link: '/contracts/' + contract.id,
        eventKey: 'accepted:' + id,
      },
      ...rejections,
    ]);
    return { contractId: contract.id, notifications };
  });
  emitCreated(result.notifications);
  return { contractId: result.contractId };
}
