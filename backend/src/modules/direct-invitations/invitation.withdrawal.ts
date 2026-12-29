/*
 * modules/direct-invitations는 회원 간 직접 의뢰와 응답을 관리한다.
 * 이 파일은 지원 거절이나 다음 발송을 처리하는 트랜잭션에서 더 이상 수락할 수 없는 의뢰를 정리한다.
 */
import type { Prisma, Project } from '../../generated/prisma/client.js';
import type { NotificationInput } from '../notifications/notification.service.js';
import { databaseNow } from '../projects/project.schedule.js';

/** 공고를 잠근 의뢰인이 거절한 지원자의 대기 건만 철회한다. 이미 처리된 의뢰에는 알림을 다시 만들지 않는다. */
export async function withdrawRejectedInvitation(
  tx: Prisma.TransactionClient,
  project: Pick<Project, 'id' | 'version' | 'ownerId' | 'title'>,
  freelancerId: string,
): Promise<NotificationInput[]> {
  const [withdrawn] = await tx.invitation.updateManyAndReturn({
    where: {
      projectId: project.id,
      projectVersion: project.version,
      clientId: project.ownerId,
      freelancerId,
      status: 'PENDING',
      freelancer: { applications: { some: { projectId: project.id, status: 'REJECTED' } } },
    },
    data: { status: 'WITHDRAWN', respondedAt: await databaseNow(tx) },
    select: { id: true },
  });
  if (!withdrawn) return [];
  return [
    {
      recipientId: freelancerId,
      type: 'INVITATION_WITHDRAWN',
      title: '지원 결과에 따라 직접 의뢰가 취소되었습니다.',
      message: project.title,
      link: '/invitations',
      eventKey: 'invite-resolved:' + withdrawn.id,
    },
  ];
}
