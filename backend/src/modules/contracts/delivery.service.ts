/*
 * modules/contracts 폴더는 계약 조건 협상과 서명부터 작업 진행, 납품과 정산까지 담당한다.
 * 이 파일은 납품 버전과 대금 보관 상태를 확인하고 의뢰인이 검수를 승인하면 모의 정산을 확정한다.
 */

import { AppError } from '../../middleware/error.middleware.js';
import { requireFunds } from '../payments/refund.service.js';
import type { DeliveryInput } from './contract.schema.js';
import { updateContract } from './contract.transaction.js';
import { settlementAmounts } from './settlement.js';

/**
 * 담당 프리랜서가 작업 중이거나 수정 요청을 받았을 때 새 납품본을 저장하고 의뢰인에게 검수를 요청한다.
 * 직전 버전이 다르면 오래된 화면에서 제출한 것이므로 409로 중단한다.
 */
export function createDelivery(userId: string, id: string, input: DeliveryInput) {
  return updateContract(id, userId, async (tx, contract) => {
    if (contract.freelancerId !== userId)
      throw new AppError(403, '작업을 맡은 프리랜서만 납품할 수 있습니다.');
    if (!['ACTIVE', 'REVISION_REQUESTED'].includes(contract.status))
      throw new AppError(409, '작업 중인 계약만 납품할 수 있습니다.');
    await requireFunds(tx, id);
    const prev = await tx.delivery.findFirst({
      where: { contractId: id },
      orderBy: { version: 'desc' },
    });
    // 처음 제출할 때는 비교 대상이 없어 양쪽을 0으로 보고 첫 버전을 1로 매긴다. 재납품할 때마다 기존 기록을 남기고 새 행을 만든다.
    const { previousVersion, ...submission } = input;
    if ((previousVersion ?? 0) !== (prev?.version ?? 0))
      throw new AppError(409, '최신 납품을 확인한 뒤 다시 제출해 주세요.');
    const delivery = await tx.delivery.create({
      data: { ...submission, version: (prev?.version ?? 0) + 1, contractId: id, authorId: userId },
    });
    await tx.contract.update({ where: { id }, data: { status: 'DELIVERED' } });
    return {
      result: delivery,
      notice: {
        type: 'DELIVERED',
        title: prev ? '수정한 결과물이 도착했어요' : '결과물이 도착했어요',
        message: '내용을 검토하고 완료를 승인해 주세요.',
        eventKey: 'delivery:' + delivery.id,
      },
    };
  });
}

/** 의뢰인이 최신 납품본을 승인하면 보관액과 계약 금액을 대조하고 계약 수수료율로 정산한 뒤 양측에 알린다. */
export function completeContract(userId: string, id: string, version?: number) {
  return updateContract(id, userId, async (tx, contract) => {
    if (contract.clientId !== userId) throw new AppError(403, '의뢰인만 검수를 승인할 수 있습니다.');
    // 첫 승인 후 같은 요청이 도착해도 기존 계약을 돌려줘 지급·정산과 알림이 반복되지 않게 한다.
    if (contract.status === 'COMPLETED') return { result: contract };
    if (contract.status !== 'DELIVERED') throw new AppError(409, '결과물 제출 후 검수할 수 있습니다.');
    const delivery = await tx.delivery.findFirst({
      where: { contractId: id },
      orderBy: { version: 'desc' },
      include: { revision: true },
    });
    // 검수 중 새 납품본이 도착하면 예전 화면에서 승인할 수 없다. 버전 없는 요청은 첫 납품에만 허용한다.
    if (!delivery || delivery.revision || delivery.version !== (version ?? 1))
      throw new AppError(409, '최신 납품본을 다시 확인해 주세요.');
    const payment = await requireFunds(tx, id);
    if (payment.amount !== contract.amount) {
      throw new AppError(409, '납품 및 대금 보관 상태를 확인해 주세요.');
    }
    // 계약 완료, 대금 지급, 정산 기록을 함께 저장한다. 하나라도 실패하면 전체가 취소된다.
    const result = await tx.contract.update({
      where: { id },
      data: { status: 'COMPLETED', completedAt: new Date() },
    });
    // RELEASED는 서비스 안에서 정산을 마쳤다는 표시다. 은행으로 송금하는 요청은 보내지 않는다.
    await tx.payment.update({ where: { id: payment.id }, data: { status: 'RELEASED' } });
    await tx.settlement.create({
      data: {
        contractId: id,
        paymentId: payment.id,
        ...settlementAmounts(payment.amount, contract.feeRate),
      },
    });
    await tx.project.update({ where: { id: contract.projectId }, data: { status: 'COMPLETED' } });
    return {
      result,
      notice: {
        type: 'SETTLED',
        both: true,
        title: '정산 완료',
        message: '검수가 끝나 정산 금액이 확정됐어요. 거래 후기를 남겨 주세요.',
        eventKey: 'settled:' + id,
      },
    };
  });
}
