/*
 * modules/direct-invitations 폴더는 의뢰인이 특정 프리랜서에게 보낸 직접 의뢰와 그 응답을 관리한다.
 * 이 파일은 공고와 의뢰의 상태를 대조하고 발송·응답 결과에 맞춰 계약과 알림을 연결한다.
 */

import type { Invitation, Prisma, Project } from '../../generated/prisma/client.js';
import { withActor } from '../../lib/prisma.js';
import { isRestricted } from '../../middleware/admin.middleware.js';
import { AppError } from '../../middleware/error.middleware.js';
import { emitCreated } from '../../realtime/notification.socket.js';
import { rejectionNotice } from '../applications/application.decision.js';
import { notify } from '../notifications/notification.service.js';
import { freelancerProfileFilter, requireCompleteProfile } from '../profile/profile.requirements.js';
import { assertOpen, assertOwner, lockProject } from '../projects/project.lock.js';
import { activateScheduledProject } from '../projects/project.schedule.js';
import type { InvitationDecision, InvitationInput } from './invitation.schema.js';
import { withdrawRejectedInvitation } from './invitation.withdrawal.js';

/** 이미 처리했거나 공고 버전이 달라진 의뢰에 답하려 할 때 사용할 409 오류를 만든다. */
const conflict = () =>
  new AppError(409, '이미 처리됐거나 공고 조건이 변경된 의뢰입니다.', 'INVITATION_EXPIRED');

/** 같은 조건의 재발송과 동시 의뢰를 구별한다. 이전에 지원이 거절된 채 남은 의뢰만 새 발송과 함께 정리한다. */
async function prepareInvitation(tx: Prisma.TransactionClient, project: Project, freelancerId: string) {
  const version = { projectId: project.id, projectVersion: project.version };
  const previous = await tx.invitation.findUnique({
    where: { projectId_freelancerId_projectVersion: { ...version, freelancerId } },
    select: { id: true },
  });
  if (previous)
    throw new AppError(
      409,
      '이 공고로 이미 의뢰했습니다. 직접 의뢰 내역을 확인해 주세요.',
      'ALREADY_INVITED',
    );
  const pending = await tx.invitation.findFirst({
    where: { ...version, status: 'PENDING' },
    select: { freelancerId: true },
  });
  if (!pending) return [];
  const withdrawals = await withdrawRejectedInvitation(tx, project, pending.freelancerId);
  if (!withdrawals.length)
    throw new AppError(
      409,
      '이미 답변을 기다리는 의뢰가 있습니다. 기존 의뢰를 먼저 취소해 주세요.',
      'INVITATION_PENDING',
    );
  return withdrawals;
}

/**
 * 공고 소유자와 모집 상태, 대상 프로필과 기존 지원 이력을 확인한 뒤 의뢰와 알림을 함께 저장한다.
 * 본인이나 예시 계정, 이용이 제한된 회원에게는 발송하지 않는다.
 */
export async function sendInvitation(clientId: string, input: InvitationInput) {
  const { projectId, freelancerId, projectVersion } = input;
  if (clientId === freelancerId) throw new AppError(403, '본인에게 의뢰할 수 없습니다.');
  if ([clientId, freelancerId, projectId].some((id) => id.startsWith('wb-market-')))
    throw new AppError(403, '프로필에서 다시 의뢰해 주세요.', 'DEMO_ONLY');
  if (await isRestricted(freelancerId)) throw new AppError(404, '의뢰할 수 없는 프리랜서입니다.');
  const result = await withActor(clientId, async (tx) => {
    const { project, now } = await lockProject(tx, projectId);
    assertOwner(project, clientId);
    assertOpen(project, now);
    if (project.version !== projectVersion)
      throw new AppError(409, '공고가 변경되었습니다. 목록을 새로고침해 주세요.');
    await requireCompleteProfile(tx, clientId, 'CLIENT');
    const target = await tx.profile.findFirst({
      where: {
        userId: freelancerId,
        ...freelancerProfileFilter,
      },
      select: { userId: true },
    });
    if (!target) throw new AppError(404, '의뢰할 수 없는 프리랜서입니다.');
    if (await tx.application.count({ where: { projectId, freelancerId } }))
      throw new AppError(409, '이미 지원한 프리랜서입니다. 지원자 관리에서 확인해 주세요.');
    // 예약 게시 작업보다 먼저 발송되면 여기서 공고를 열고, 실제로 게시된 버전으로 저장한다.
    const version = await activateScheduledProject(tx, project, now);
    const withdrawals = await prepareInvitation(tx, { ...project, version }, freelancerId);
    const { id } = await tx.invitation.create({
      data: { ...input, clientId, projectVersion: version },
      select: { id: true },
    });
    const events = await notify(tx, [
      ...withdrawals,
      {
        recipientId: freelancerId,
        type: 'INVITATION_SENT',
        title: '새로운 직접 의뢰가 도착했습니다.',
        message: project.title,
        link: '/invitations',
        eventKey: 'invite:' + id,
      },
    ]);
    return { id, events };
  });
  emitCreated(result.events);
  return { id: result.id };
}

type AcceptanceRow = { contract_id: string; rejected_id: string | null; recipient_id: string | null };

/**
 * 프리랜서의 필수 정보를 확인하고 DB의 수락 함수에서 계약 ID와 탈락한 지원자 정보를 받는다.
 * 의뢰인에게는 협상 링크를, 다른 대기 지원자에게는 선정 결과를 안내한다.
 */
async function accept(tx: Prisma.TransactionClient, invitation: Invitation, title: string) {
  await requireCompleteProfile(tx, invitation.freelancerId, 'FREELANCER');
  // 아래 SELECT가 호출하는 DB 함수가 선정과 계약 생성, 다른 지원자의 거절까지 처리한다.
  // 수신자가 이미 낸 대기 중 지원서가 있으면 활용하고, 처음이면 공고 조건으로 지원서를 만들어 계약에 연결한다.
  const rows = await tx.$queryRaw<
    AcceptanceRow[]
  >`SELECT * FROM public.wb_accept_invitation(${invitation.id})`;
  if (!rows.length) throw conflict();
  const contractId = rows[0].contract_id;
  // 다른 지원자가 없을 때도 계약 ID는 반환된다. 지원서와 수신자 ID가 모두 있는 행만 거절 안내로 바꾼다.
  const rejections = rows.flatMap(({ rejected_id: id, recipient_id: freelancerId }) =>
    id && freelancerId
      ? [rejectionNotice({ id, freelancerId }, title, '다른 지원자가 선정되었습니다.')]
      : [],
  );
  const events = await notify(tx, [
    {
      recipientId: invitation.clientId,
      type: 'INVITATION_ACCEPTED',
      title: '직접 의뢰를 수락했습니다.',
      message: title + ' · 계약 조건을 협의해 주세요.',
      link: '/contracts/' + contractId,
      eventKey: 'invite-accepted:' + invitation.id,
    },
    ...rejections,
  ]);
  return { contractId, events };
}

/** 보낸 사람은 철회할 수 있고 받은 사람은 수락하거나 거절할 수 있다. 수락 때만 새 계약 ID를 반환한다. */
export async function respondToInvitation(userId: string, id: string, decision: InvitationDecision) {
  const withdraw = decision === 'withdraw';
  const result = await withActor(userId, async (tx) => {
    const where = withdraw ? { id, clientId: userId } : { id, freelancerId: userId };
    const reference = await tx.invitation.findFirst({ where, select: { projectId: true } });
    if (!reference) throw new AppError(404, '의뢰를 찾을 수 없습니다.');
    // 응답과 공고 마감이 겹칠 수 있어 공고 잠금을 얻은 뒤에도 의뢰가 대기 중인지, 같은 버전인지 다시 확인한다.
    const { project, now } = await lockProject(tx, reference.projectId);
    const invitation = await tx.invitation.findFirst({ where: { ...where, status: 'PENDING' } });
    if (!invitation || project.version !== invitation.projectVersion) throw conflict();
    assertOpen(project, now);
    // 과거에 일반 지원이 거절되고 의뢰만 대기로 남은 경우에도 조회 결과와 동일하게 응답을 막는다.
    const rejected = await tx.application.findFirst({
      where: { projectId: project.id, freelancerId: invitation.freelancerId, status: 'REJECTED' },
      select: { id: true },
    });
    if (rejected) throw conflict();
    if (decision === 'accept') return accept(tx, invitation, project.title);
    // 거절과 철회는 의뢰만 끝낸다. 아직 대기 중인 한 건을 바꾼 경우에만 상대방에게 결과를 보낸다.
    const { count } = await tx.invitation.updateMany({
      where: { ...where, status: 'PENDING' },
      data: {
        status: withdraw ? 'WITHDRAWN' : 'DECLINED',
        respondedAt: now,
      },
    });
    if (count !== 1) throw conflict();
    const events = await notify(tx, [
      {
        recipientId: withdraw ? invitation.freelancerId : invitation.clientId,
        type: withdraw ? 'INVITATION_WITHDRAWN' : 'INVITATION_DECLINED',
        title: withdraw ? '직접 의뢰가 취소되었습니다.' : '프리랜서가 의뢰를 거절했습니다.',
        message: project.title,
        link: '/invitations',
        eventKey: 'invite-resolved:' + id,
      },
    ]);
    return { contractId: null, events };
  });
  emitCreated(result.events);
  return { contractId: result.contractId };
}
