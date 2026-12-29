/*
 * modules/contracts 폴더는 계약 조건 협상과 서명부터 작업 진행, 납품과 정산까지 담당한다.
 * 이 파일은 당사자의 계약을 조회하고 제안·수락·거절·서명에 따라 거래의 다음 단계를 결정한다.
 */

import { randomUUID } from 'node:crypto';

import type { Contract, Prisma } from '../../generated/prisma/client.js';
import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { appendMessage } from '../chat/chat.service.js';
import { contractAmountSchema, type OfferInput, type SignInput } from './contract.schema.js';
import { updateContract } from './contract.transaction.js';
import { settlementNetAmount } from './settlement.js';

const participant = { select: { id: true, name: true } };
const summary = {
  project: { select: { title: true } },
  client: participant,
  freelancer: participant,
};

/** 양쪽 역할로 참여한 계약을 함께 찾아 프로젝트 제목과 당사자, 금액, 상태를 최근 변경순으로 반환한다. */
export function getContracts(userId: string) {
  return withActor(userId, (tx) =>
    tx.contract.findMany({
      where: { OR: [{ clientId: userId }, { freelancerId: userId }] },
      select: { id: true, status: true, amount: true, updatedAt: true, ...summary },
      orderBy: { updatedAt: 'desc' },
    }),
  );
}

/**
 * 당사자가 계약 하나를 열 때 제안과 납품 이력, 최신 결제 한 건, 정산과 후기를 함께 가져온다.
 * 계약이 보이지 않으면 404를 반환하고, 이전 정산 내역도 표시할 수 있도록 순지급액을 보완한다.
 */
export async function getContract(userId: string, id: string) {
  const contract = await withActor(userId, (tx) =>
    tx.contract.findFirst({
      // 주소로 받은 계약 번호가 맞아도 내 거래가 아니면 조회되지 않는다. 두 역할 중 어느 쪽으로 참여했는지 함께 확인한다.
      where: { id, OR: [{ clientId: userId }, { freelancerId: userId }] },
      include: {
        ...summary,
        project: { select: { title: true, description: true } },
        application: { select: { amount: true, duration: true, message: true } },
        offers: { orderBy: { version: 'desc' } },
        signatures: { select: { signerId: true, name: true, signedAt: true, version: true } },
        progress: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] },
        deliveries: { orderBy: { version: 'desc' }, include: { revision: true } },
        // 한 계약에 실패한 주문과 다시 시도한 주문이 함께 남을 수 있다. 상세 화면에는 가장 최근 주문의 상태만 표시한다.
        payments: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { orderId: true, amount: true, status: true, provider: true },
        },
        settlement: {
          select: { amount: true, feeRate: true, feeAmount: true, netAmount: true, createdAt: true },
        },
        reviews: { orderBy: { createdAt: 'asc' } },
      },
    }),
  );
  if (!contract) throw new AppError(404, '계약을 찾을 수 없습니다.');
  // 재협상 전 서명은 이력으로만 남긴다. 화면에는 현재 조건에 동의한 서명만 보여 준다.
  const signatures = contract.signatures.filter((s) => s.version === contract.version);
  const stored = contract.settlement;
  const settlement = stored && { ...stored, netAmount: settlementNetAmount(stored) };
  return { ...contract, signatures, settlement };
}

/** 요청자가 확인한 버전과 저장된 버전이 다르면 409로 중단해 이전 화면의 결정이 새 조건에 적용되는 일을 막는다. */
export function ensureVersion(contract: Pick<Contract, 'version'>, version: number) {
  if (contract.version !== version)
    throw new AppError(409, '계약 조건이 바뀌었습니다. 최신 제안을 확인해 주세요.');
}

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

/**
 * 계약 금액이 비었거나 현재 결제 범위를 벗어나면 409로 중단하고 새 제안을 안내한다.
 * 최소 결제액이 도입되기 전에 저장한 계약도 서명 전에 조건을 다시 정할 수 있다.
 */
function ensurePayable(amount: number | null) {
  if (!contractAmountSchema.safeParse(amount).success)
    throw new AppError(
      409,
      '카드 결제가 가능한 금액으로 조건을 다시 제안해 주세요. 최소 금액은 100원입니다.',
    );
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
    const details = await tx.contract.findUniqueOrThrow({ where: { id: contractId }, select: summary });
    const { amount, duration, scope } = offer;
    ensurePayable(amount);
    // 수락 시점의 이름과 수수료 조건을 문안에 저장해 나중에 계약서를 열어도 같은 내용을 보여 준다.
    const terms = [
      '프로젝트 · ' + details.project.title,
      '의뢰인 · ' + details.client.name + '\n프리랜서 · ' + details.freelancer.name,
      '작업 범위\n' + scope,
      '계약 금액 ' +
        amount.toLocaleString('ko-KR') +
        '원 · 대금 보관일로부터 ' +
        duration +
        '일 이내 납품',
      '양측이 서명하고 의뢰인이 결제를 완료하면 작업을 시작합니다. 프리랜서가 납품한 결과물을 의뢰인이 검수하고 승인하면 정산 금액이 확정됩니다.',
      contract.feeRate === 10
        ? '검수 승인 시 계약 총액의 10%를 수수료로 차감합니다. 1원 미만은 버립니다.'
        : '기존 계약 조건에 따라 수수료가 없습니다.',
      '결제와 정산은 서비스 내 기록으로만 처리합니다.',
    ].join('\n\n');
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

/** 당사자가 확인한 현재 버전에 한 번씩만 서명을 저장한다. 첫 서명은 상대방에게, 양측 서명 완료는 두 사람에게 알린다. */
export function signContract(userId: string, id: string, input: SignInput) {
  return updateContract(id, userId, async (tx, contract) => {
    ensureVersion(contract, input.version);
    if (contract.status !== 'SIGNING') throw new AppError(409, '지금은 서명할 수 없습니다.');
    ensurePayable(contract.amount);
    const { version, name, drawing } = input;
    // 예전 버전에 남긴 서명은 현재 금액에 동의했다는 뜻이 아니므로 현재 버전에 속한 서명만 센다.
    const signatures = await tx.signature.findMany({
      where: { contractId: id, version },
      select: { signerId: true },
    });
    if (signatures.some((s) => s.signerId === userId)) throw new AppError(409, '이미 서명하셨습니다.');
    const signature = await tx.signature.create({
      data: { contractId: id, signerId: userId, version, name, drawing },
    });
    // signatures는 이번 서명을 넣기 전에 읽었다. 한 건이 있었다면 방금 두 번째 서명이 끝났다.
    const bothSigned = signatures.length === 1;
    const result = await tx.contract.update({
      where: { id },
      data: { status: bothSigned ? 'SIGNED' : 'SIGNING' },
    });
    return {
      result,
      notice: {
        both: bothSigned,
        type: 'CONTRACT_SIGNED',
        title: '계약 서명 알림',
        message: bothSigned
          ? '양측 서명이 완료되었습니다.'
          : '상대방이 서명했습니다. 계약을 확인해 주세요.',
        eventKey: 'signature:' + signature.id,
      },
    };
  });
}
