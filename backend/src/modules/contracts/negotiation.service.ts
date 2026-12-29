/*
 * modules/contracts 폴더는 계약 조건 협상과 서명부터 작업 진행, 납품과 정산까지 담당한다.
 * 이 파일은 체결 전 협상 종료와 공고 취소를 구분하고 기존 지원서와 모집 상태를 함께 정리한다.
 */

import type { Contract } from '../../generated/prisma/client.js';
import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { emitCreated } from '../../realtime/notification.socket.js';
import { notify } from '../notifications/notification.service.js';
import { assertOwner, lockProject } from '../projects/project.lock.js';
import { ensureVersion } from './contract.service.js';
import { updateContract } from './contract.transaction.js';

type EndInput = { reason: string; version: number };

/** 협상 중이거나 아직 양측 서명이 끝나지 않은 계약에서만 종료를 허용한다. 요청한 버전도 최신이어야 한다. */
function assertNegotiating(contract: Contract, version: number) {
  if (!['NEGOTIATING', 'SIGNING'].includes(contract.status))
    throw new AppError(409, '체결되거나 종료한 계약은 취소할 수 없습니다.');
  ensureVersion(contract, version);
}

/**
 * 협상 종료와 마지막 서명이 함께 성공하지 않도록 같은 행을 잠근다. 기존 제안과 서명은 보존한다.
 * 현재 선정된 지원서만 거절로 바꾸고 양측에 사유를 알린다. 공고까지 취소할 때는 소유자와 공고 ID도 확인한다.
 */
export function endNegotiation(userId: string, id: string, input: EndInput, cancelProjectId?: string) {
  return updateContract(id, userId, async (tx, contract) => {
    assertNegotiating(contract, input.version);
    const { project, now } = await lockProject(tx, contract.projectId);
    if (cancelProjectId) {
      assertOwner(project, userId);
      if (project.id !== cancelProjectId) throw new AppError(409, '연결된 프로젝트를 확인해 주세요.');
    }
    if (project.status !== 'MATCHED') throw new AppError(409, '협상 중인 공고가 아닙니다.');
    const reason = (cancelProjectId ? '프로젝트 취소 · ' : '협상 종료 · ') + input.reason;
    // 최종 결렬 때 마감 기한이 남은 공고만 다시 연다. 공고 자체를 취소한 경우에는 재모집하지 않는다.
    const reopened = !cancelProjectId && project.deadline > now;
    const status = reopened ? 'OPEN' : 'CLOSED';
    const title = reopened ? '협상이 끝나 모집을 다시 시작했어요' : '협상이 끝나 모집을 마감했어요';
    // 재모집하더라도 전에 거절된 사람의 지원서를 대기 상태로 되돌리지는 않는다. 협상이 끝난 한 건만 갱신한다.
    await tx.application.update({
      where: { id: contract.applicationId, status: 'ACCEPTED' },
      data: { status: 'REJECTED', rejectionReason: reason },
    });
    await tx.project.update({
      where: { id: project.id },
      data: {
        status: cancelProjectId ? 'CANCELLED' : status,
        version: { increment: 1 },
        ...(cancelProjectId && { cancelledAt: now, cancellationReason: input.reason }),
      },
    });
    const result = await tx.contract.update({
      where: { id },
      data: {
        status: cancelProjectId ? 'CANCELLED' : 'ENDED',
        endedAt: now,
        endReason: input.reason,
      },
    });
    return {
      result,
      notice: {
        both: true,
        type: cancelProjectId ? 'PROJECT_CANCELLED' : 'NEGOTIATION_ENDED',
        title: cancelProjectId ? '프로젝트가 취소됐어요' : title,
        message: reason,
        eventKey: 'negotiation-end:' + id,
      },
    };
  });
}

/**
 * 공고 소유자가 취소를 요청하면 연결된 계약이 있는 경우 협상 종료와 함께 처리한다.
 * 계약 ID가 없는 경우 공고 버전을 확인하고 대기자만 거절로 바꿔 취소 사유를 보낸다.
 */
export async function cancelProject(
  userId: string,
  id: string,
  input: EndInput & { contractId?: string },
) {
  // 협상 중이면 화면이 보낸 버전은 계약의 버전이다. 선정 전에는 공고 자체의 버전을 기준으로 취소한다.
  if (input.contractId) {
    await endNegotiation(userId, input.contractId, input, id);
    return { id, status: 'CANCELLED' };
  }
  const { result, alerts } = await withActor(userId, async (tx) => {
    const { project, now } = await lockProject(tx, id);
    assertOwner(project, userId);
    ensureVersion(project, input.version);
    if (!['OPEN', 'SCHEDULED', 'CLOSED'].includes(project.status))
      throw new AppError(409, '최신 공고 또는 계약 화면에서 상태를 확인해 주세요.');
    const reason = '프로젝트 취소 · ' + input.reason;
    // 이번에 상태가 바뀐 지원서만 반환받아 알림 수신자를 정한다. 이미 거절된 지원자의 사유는 덮어쓰지 않는다.
    const recipients = await tx.application.updateManyAndReturn({
      where: { projectId: id, status: 'PENDING' },
      data: { status: 'REJECTED', rejectionReason: reason },
      select: { id: true, freelancerId: true },
    });
    const result = await tx.project.update({
      where: { id },
      data: {
        status: 'CANCELLED',
        cancelledAt: now,
        cancellationReason: input.reason,
        version: { increment: 1 },
      },
      select: { id: true, status: true },
    });
    const alerts = await notify(
      tx,
      recipients.map((app) => ({
        recipientId: app.freelancerId,
        type: 'PROJECT_CANCELLED',
        link: '/me/applications',
        title: '지원하신 프로젝트가 취소됐어요',
        message: reason,
        eventKey: 'cancelled:' + app.id,
      })),
    );
    return { result, alerts };
  });
  // DB에 취소와 알림을 모두 기록한 뒤 각 사용자에게 새 알림이 있음을 보낸다.
  emitCreated(alerts);
  return result;
}
