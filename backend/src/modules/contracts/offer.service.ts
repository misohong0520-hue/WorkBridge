/*
 * modules/contracts 폴더는 계약 조건 협상과 서명부터 작업 진행, 납품과 정산까지 담당한다.
 * 새 조건을 채팅과 계약에 함께 기록하고, 상대방이 최신 제안을 거절하거나 수락할 때 협상 상태를 변경한다.
 */

import { randomUUID } from 'node:crypto';

import type { Contract, Prisma } from '../../generated/prisma/client.js';
import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { appendMessage } from '../chat/chat.service.js';
import type { OfferInput } from './contract.schema.js';
import { buildContractTerms, ensurePayable } from './contract.terms.js';
import { ensureVersion, updateContract } from './contract.transaction.js';

/** 협상 또는 서명 중인 계약에 새 버전의 조건을 제시한다. 같은 제안 ID를 채팅 메시지에도 연결한다. */
export function createOffer(userId: string, id: string, input: OfferInput) {
  return updateContract(id, userId, async (tx, contract) => {
    ensureVersion(contract, input.version);
    if (!['NEGOTIATING', 'SIGNING'].includes(contract.status)) {
      throw new AppError(409, '서명이 끝난 계약은 조건을 변경할 수 없습니다.');
    }
    const version = contract.version + 1;
    const offer = await tx.offer.create({
      data: { ...input, contractId: id, authorId: userId, version },
    });
    // 새 조건에는 다시 동의해야 하므로 확정 문안·금액·기간을 비우고 협상 단계로 돌아간다.
    await tx.contract.update({
      where: { id },
      data: { status: 'NEGOTIATING', version, terms: null, amount: null, duration: null },
    });
    // 채팅에 금액을 별도로 저장하면 수정된 계약과 달라질 수 있다. 메시지에 제안 ID를 넣어 두 화면이 같은 조건을 참조한다.
    const message = await appendMessage(
      tx,
      userId,
      id,
      { text: '계약 조건 제안', requestId: randomUUID() },
      undefined,
      offer.id,
    );
    return {
      sequence: message.sequence,
      result: offer,
      notice: {
        type: 'OFFER_CREATED',
        title: '새로운 계약 제안',
        message: '금액과 작업 기간을 검토해 주세요.',
        eventKey: 'offer:' + offer.id,
      },
    };
  });
}

/** 제안에 응답하기 전에 잠가야 할 계약 ID를 찾는다. 요청자가 볼 수 없는 제안은 404로 처리한다. */
async function findContractId(userId: string, offerId: string) {
  const offer = await withActor(userId, (tx) =>
    tx.offer.findUnique({ where: { id: offerId }, select: { contractId: true } }),
  );
  if (!offer) throw new AppError(404, '제안을 찾을 수 없습니다.');
  return offer.contractId;
}

/** 이 계약의 최신 제안을 받은 상대방만 결정할 수 있다. 작성자 본인이나 이미 처리된 제안에 대한 요청은 거절한다. */
async function pendingOffer(
  tx: Prisma.TransactionClient,
  contract: Contract,
  userId: string,
  offerId: string,
) {
  // 같은 제안을 동시에 수락·거절할 수 없도록 계약을 잠근 뒤 상태를 다시 확인한다.
  const offer = await tx.offer.findFirst({ where: { id: offerId, contractId: contract.id } });
  if (!offer) throw new AppError(404, '제안을 찾을 수 없습니다.');
  ensureVersion(contract, offer.version);
  if (offer.authorId === userId) throw new AppError(403, '제안을 받은 상대방만 결정할 수 있습니다.');
  if (contract.status !== 'NEGOTIATING' || offer.rejectedAt || offer.acceptedAt)
    throw new AppError(409, '이미 처리되었거나 종료된 제안입니다.');
  return offer;
}

/** 상대방의 최신 제안에 거절 시각을 기록하고 작성자에게 알린다. 계약은 다음 제안을 받을 수 있도록 협상 단계에 둔다. */
export async function rejectOffer(userId: string, offerId: string) {
  const id = await findContractId(userId, offerId);
  return updateContract(id, userId, async (tx, contract) => {
    // 상세 화면을 연 뒤 새 제안이 왔다면 예전 제안을 거절하지 않도록 저장 직전에 대상과 현재 버전을 확인한다.
    const offer = await pendingOffer(tx, contract, userId, offerId);
    const result = await tx.offer.update({ where: { id: offer.id }, data: { rejectedAt: new Date() } });
    return {
      result,
      notice: {
        type: 'OFFER_REJECTED',
        title: '제안한 조건이 거절됐어요',
        message: '대화에서 조건을 조율하고 다시 제안해 주세요.',
        eventKey: 'offer-rejected:' + offer.id,
      },
    };
  });
}

/** 수락할 제안과 결제 가능 금액을 확인하고 당사자·작업 범위·금액·기간을 담은 문안을 만들어 서명 단계로 넘긴다. */
export async function acceptOffer(userId: string, offerId: string) {
  const contractId = await findContractId(userId, offerId);
  return updateContract(contractId, userId, async (tx, contract) => {
    const offer = await pendingOffer(tx, contract, userId, offerId);
    const { amount, duration, scope } = offer;
    ensurePayable(amount);
    // 수락 순간의 당사자 이름과 제목만 읽는다. 제안에 담긴 금액과 범위는 위에서 검증한 최신 버전을 쓴다.
    const details = await tx.contract.findUniqueOrThrow({
      where: { id: contractId },
      select: {
        project: { select: { title: true } },
        client: { select: { name: true } },
        freelancer: { select: { name: true } },
      },
    });
    const terms = buildContractTerms({
      projectTitle: details.project.title,
      clientName: details.client.name,
      freelancerName: details.freelancer.name,
      feeRate: contract.feeRate,
      amount,
      duration,
      scope,
    });
    // 제안 수락은 두 사람이 서명할 문안을 정하는 단계다. 테스트 결제는 이 문안에 두 사람이 모두 서명한 뒤 가능하다.
    await tx.offer.update({ where: { id: offer.id }, data: { acceptedAt: new Date() } });
    const result = await tx.contract.update({
      where: { id: contract.id },
      data: { status: 'SIGNING', amount, duration, terms },
    });
    return {
      result,
      notice: {
        type: 'OFFER_ACCEPTED',
        title: '제안이 수락됐어요',
        message: '계약 내용을 확인하고 서명해 주세요.',
        eventKey: 'accepted-offer:' + offer.id,
      },
    };
  });
}
