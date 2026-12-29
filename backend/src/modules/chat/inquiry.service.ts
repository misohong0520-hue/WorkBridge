/*
 * modules/chat은 계약 전 문의와 계약 후 대화를 관리한다.
 * 이 파일은 세 화면에서 받은 번호로 문의 상대를 찾고 같은 공고·같은 상대의 기존 대화를 다시 연다.
 */

import type { Prisma } from '../../generated/prisma/client.js';
import { withActor } from '../../lib/prisma.js';
import { isRestricted } from '../../middleware/admin.middleware.js';
import { AppError } from '../../middleware/error.middleware.js';
import { freelancerProfileFilter } from '../profile/profile.requirements.js';
import { assertOpen, lockProject } from '../projects/project.lock.js';
import { databaseNow, effectiveStatus } from '../projects/project.schedule.js';
import type { InquiryInput } from './chat.schema.js';

type Tx = Prisma.TransactionClient;
type Target = { hostId: string; memberId: string; projectId: string | null };
const person = { select: { id: true, name: true, image: true } } as const;

/** 한 문의 안에서는 공고·프로필 주인과 상대 회원 두 사람만 조회와 발송을 할 수 있다. */
export function inquiryParticipant(userId: string) {
  return { OR: [{ hostId: userId }, { memberId: userId }] };
}

/** 공고 문의는 방문자가 먼저 시작하든 작성자가 먼저 연락하든 공고 주인이 항상 host다. */
async function identifyTarget(tx: Tx, userId: string, input: InquiryInput): Promise<Target> {
  if ('freelancerId' in input) {
    const profile = await tx.profile.findFirst({
      where: { userId: input.freelancerId, ...freelancerProfileFilter },
      select: { userId: true },
    });
    if (!profile) throw new AppError(404, '문의할 프리랜서를 찾을 수 없습니다.');
    return { hostId: profile.userId, memberId: userId, projectId: null };
  }
  if ('applicationId' in input) {
    // 작성자에게만 보이는 지원서에서 상대의 번호를 찾는다. 브라우저가 임의로 지정한 수신자는 받지 않는다.
    const application = await tx.application.findFirst({
      where: { id: input.applicationId, project: { ownerId: userId, deletedAt: null } },
      select: { projectId: true, freelancerId: true },
    });
    if (!application) throw new AppError(404, '지원서를 찾을 수 없습니다.');
    return { hostId: userId, memberId: application.freelancerId, projectId: application.projectId };
  }
  const project = await tx.project.findFirst({
    where: { id: input.projectId, deletedAt: null, status: { not: 'DRAFT' } },
    select: { id: true, ownerId: true },
  });
  if (!project) throw new AppError(404, '공고를 찾을 수 없습니다.');
  return { hostId: project.ownerId, memberId: userId, projectId: project.id };
}

/** 문의 시작과 지원자 선정이 겹칠 때 공고를 잠근 뒤 모집 상태와 지원서의 최신 상태를 확인한다. */
async function verifyTarget(tx: Tx, target: Target, input: InquiryInput) {
  if (!target.projectId) return;
  const { project, now } = await lockProject(tx, target.projectId);
  assertOpen(project, now);
  if ('applicationId' in input) {
    const pending = await tx.application.findFirst({
      where: {
        id: input.applicationId,
        projectId: project.id,
        freelancerId: target.memberId,
        status: 'PENDING',
      },
      select: { id: true },
    });
    if (!pending) throw new AppError(409, '검토 중인 지원자에게만 새 문의를 시작할 수 있습니다.');
  }
}

/** 첫 메시지 전까지는 빈 대화만 준비한다. 두 화면이 동시에 요청해도 DB의 고유 조건으로 한 방만 남는다. */
export async function openInquiry(userId: string, input: InquiryInput) {
  const target = await withActor(userId, (tx) => identifyTarget(tx, userId, input));
  const { hostId, memberId, projectId } = target;
  if (hostId === memberId) throw new AppError(403, '본인에게는 문의할 수 없습니다.');
  const otherId = userId === hostId ? memberId : hostId;
  if (await isRestricted(otherId)) throw new AppError(404, '문의 상대를 찾을 수 없습니다.');

  return withActor(userId, async (tx) => {
    await verifyTarget(tx, target, input);
    await tx.inquiry.createMany({ data: [target], skipDuplicates: true });
    // 프로필에서 양쪽이 서로에게 연락한 경우에는 먼저 개설한 방향과 관계없이 같은 방을 찾는다.
    const where = projectId
      ? target
      : {
          projectId: null,
          OR: [
            { hostId, memberId },
            { hostId: memberId, memberId: hostId },
          ],
        };
    return tx.inquiry.findFirstOrThrow({ where, select: { id: true } });
  });
}

/** 계약 전 대화 참여 여부를 확인한다. 모집이 끝나도 이전 메시지와 파일은 당사자가 열람할 수 있다. */
export async function inquiryRoom(tx: Tx, userId: string, id: string) {
  const room = await tx.inquiry.findFirst({
    where: { id, ...inquiryParticipant(userId) },
    select: {
      id: true,
      hostId: true,
      memberId: true,
      projectId: true,
      host: person,
      member: person,
      project: {
        select: { title: true, status: true, deletedAt: true, startsAt: true, deadline: true },
      },
    },
  });
  if (!room) throw new AppError(404, '문의 대화를 찾을 수 없습니다.');
  const post = room.project;
  const visible = post && !post.deletedAt && post.status !== 'DRAFT';
  const readOnly =
    room.projectId !== null && (!visible || effectiveStatus(post, await databaseNow(tx)) !== 'OPEN');
  return {
    id,
    hostId: room.hostId,
    memberId: room.memberId,
    readOnly,
    counterpart: userId === room.hostId ? room.member : room.host,
    project: room.projectId ? { id: room.projectId, title: visible ? post.title : '종료된 공고' } : null,
  };
}
