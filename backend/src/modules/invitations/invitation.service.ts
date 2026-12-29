/*
 * modules/invitations 폴더는 의뢰인이 특정 프리랜서에게 보낸 직접 의뢰와 그 응답을 관리한다.
 * 이 파일은 공고와 의뢰의 상태를 대조하고 발송·응답 결과에 맞춰 계약과 알림을 연결한다.
 */

import type { Invitation, Prisma } from '../../generated/prisma/client.js';
import { withActor } from '../../lib/prisma.js';
import { isRestricted } from '../../middleware/admin.middleware.js';
import { AppError } from '../../middleware/error.middleware.js';
import { emitCreated } from '../../realtime/notification.socket.js';
import { rejectionNotice } from '../applications/application.decision.js';
import { notify } from '../notifications/notification.service.js';
import { freelancerProfileFilter, requireCompleteProfile } from '../profile/profile.requirements.js';
import { assertOpen, assertOwner, lockProject } from '../projects/project.lock.js';
import { databaseNow, effectiveStatus } from '../projects/project.schedule.js';
import type { InvitationDecision, InvitationInput } from './invitation.schema.js';

/** 이미 처리했거나 공고 버전이 달라진 의뢰에 답하려 할 때 사용할 409 오류를 만든다. */
const conflict = () =>
  new AppError(409, '이미 처리됐거나 공고 조건이 변경된 의뢰입니다.', 'INVITATION_EXPIRED');

/** 본인이 보낸 의뢰와 받은 의뢰를 최신순으로 읽고 양측 이름, 현재 표시 상태와 연결된 계약 ID를 반환한다. */
export function listInvitations(userId: string) {
  return withActor(userId, async (tx) => {
    const entries = await tx.invitation.findMany({
      where: { OR: [{ clientId: userId }, { freelancerId: userId }] },
      include: { client: { select: { name: true } }, freelancer: { select: { name: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    // 삭제된 공고는 수신자에게 권한이 없으므로 필수 관계 조회에서 제외한다.
    const projects = await tx.project.findMany({
      where: { id: { in: entries.map((x) => x.projectId) }, deletedAt: null },
      select: { id: true, title: true, status: true, deadline: true, startsAt: true, version: true },
    });
    // 의뢰마다 공고를 다시 조회하지 않도록 ID로 찾는 표를 만든다. 읽을 수 없는 공고는 표에 없어도 의뢰 이력을 남긴다.
    const byId = new Map(projects.map((p) => [p.id, p]));
    const now = await databaseNow(tx);
    return entries.map(
      ({
        id,
        projectId,
        clientId,
        freelancerId,
        client,
        freelancer,
        message,
        status,
        createdAt,
        contractId,
        projectVersion,
      }) => {
        const p = byId.get(projectId);
        // 공고가 사라지거나 조건·모집 상태가 바뀌면 대기 중인 의뢰만 만료로 표시한다. 기존 응답 기록은 유지한다.
        const expired =
          status === 'PENDING' &&
          (!p || p.version !== projectVersion || effectiveStatus(p, now) !== 'OPEN');
        return {
          id,
          projectId,
          clientId,
          freelancerId,
          title: p?.title ?? '삭제된 프로젝트',
          clientName: client.name,
          freelancerName: freelancer.name,
          message,
          status: expired ? 'EXPIRED' : status,
          createdAt,
          contractId,
        };
      },
    );
  });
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
    if (project.version !== projectVersion || project.status !== 'OPEN')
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
    // 같은 공고 버전에서 이전에 의뢰한 사람에게 다시 보내거나, 답변을 기다리면서 다른 사람에게 보내는 경우를 구분한다.
    const duplicate = await tx.invitation.findFirst({
      where: { projectId, projectVersion, OR: [{ freelancerId }, { status: 'PENDING' }] },
      select: { freelancerId: true },
    });
    if (duplicate)
      throw new AppError(
        409,
        duplicate.freelancerId === freelancerId
          ? '이 공고로 이미 의뢰했습니다. 직접 의뢰 내역을 확인해 주세요.'
          : '이미 답변을 기다리는 의뢰가 있습니다. 기존 의뢰를 먼저 취소해 주세요.',
      );
    const { id } = await tx.invitation.create({ data: { ...input, clientId }, select: { id: true } });
    const events = await notify(tx, [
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
