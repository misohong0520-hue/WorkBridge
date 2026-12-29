/*
 * modules/contracts 폴더는 계약 조건 협상과 서명부터 작업 진행, 납품과 정산까지 담당한다.
 * 이 파일은 계약의 작업 기록을 조회·추가하고 최신 납품본에 대한 수정 요청을 처리한다.
 */

import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { requireFunds } from '../payments/refund.service.js';
import { updateContract } from './contract.transaction.js';

/** 계약에 참여한 회원인지 확인하고 작성 시각이 최신인 진행 기록부터 반환한다. */
export function listProgress(userId: string, contractId: string) {
  return withActor(userId, async (tx) => {
    const participant = await tx.contract.findFirst({
      where: { id: contractId, OR: [{ clientId: userId }, { freelancerId: userId }] },
      select: { id: true },
    });
    if (!participant) throw new AppError(404, '계약을 찾을 수 없습니다.');
    return tx.progressEntry.findMany({
      where: { contractId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  });
}

/** 담당 프리랜서의 진행률과 작업 메모를 저장하고 의뢰인에게 알린다. 진행률이 100%여도 검수나 정산은 시작하지 않는다. */
export function recordProgress(userId: string, id: string, input: { percent: number; note: string }) {
  return updateContract(id, userId, async (tx, contract) => {
    if (contract.freelancerId !== userId) throw new AppError(403, '담당 프리랜서만 기록할 수 있습니다.');
    if (!['ACTIVE', 'REVISION_REQUESTED'].includes(contract.status))
      throw new AppError(409, '작업 중에만 진행률을 기록할 수 있습니다.');
    await requireFunds(tx, id);
    // 진행률을 덮어쓰지 않고 매번 새 기록을 남겨 의뢰인이 이전 메모와 변화 과정을 볼 수 있다.
    const result = await tx.progressEntry.create({
      data: { contractId: id, authorId: userId, ...input },
    });
    return {
      result,
      notice: {
        type: 'PROGRESS',
        title: '진행률 ' + result.percent + '%',
        message: '작업 내용을 확인해 보세요.',
        eventKey: 'progress:' + result.id,
      },
    };
  });
}

/** 의뢰인이 현재 검수 중인 납품본에만 수정 사유를 남기고, 프리랜서가 재납품할 수 있는 상태로 계약을 바꾼다. */
export async function requestRevision(userId: string, deliveryId: string, reason: string) {
  const item = await withActor(userId, (tx) => tx.delivery.findUnique({ where: { id: deliveryId } }));
  if (!item) throw new AppError(404, '납품을 찾을 수 없습니다.');
  return updateContract(item.contractId, userId, async (tx, contract) => {
    if (contract.clientId !== userId) throw new AppError(403, '의뢰인만 수정을 요청할 수 있습니다.');
    // 납품본을 처음 조회한 뒤 상태가 바뀔 수 있으므로 계약 잠금을 확보한 시점의 최신본과 다시 대조한다.
    const latest = await tx.delivery.findFirst({
      where: { contractId: item.contractId },
      orderBy: { version: 'desc' },
    });
    if (contract.status !== 'DELIVERED' || latest?.id !== deliveryId)
      throw new AppError(409, '최신 납품본에만 수정을 요청할 수 있습니다.');
    await requireFunds(tx, item.contractId);
    const result = await tx.revisionRequest.create({ data: { deliveryId, reason } });
    await tx.contract.update({ where: { id: item.contractId }, data: { status: 'REVISION_REQUESTED' } });
    return {
      result,
      notice: {
        type: 'REVISION',
        title: '수정 요청이 도착했어요',
        message: '요청 내용을 확인하고 새 버전을 제출해 주세요.',
        eventKey: 'revision:' + deliveryId,
      },
    };
  });
}
