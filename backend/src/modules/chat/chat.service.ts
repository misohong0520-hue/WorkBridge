/*
 * modules/chat 폴더는 계약 전 문의와 계약 대화의 메시지·첨부·읽음 위치를 관리한다.
 * 이 파일은 계약 참여자를 확인하고 메시지 순번과 읽음 위치를 저장한 뒤 변경 사실을 당사자에게 알린다.
 */

import type { Prisma } from '../../generated/prisma/client.js';
import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { emitChat } from '../../realtime/notification.socket.js';
import type { MessageInput } from './chat.schema.js';

type Tx = Prisma.TransactionClient;
const messageFields = {
  id: true,
  senderId: true,
  sequence: true,
  text: true,
  offerId: true,
  createdAt: true,
  attachment: { select: { id: true, contentType: true, size: true } },
} as const;
export const pageSize = 40;
const closed = ['COMPLETED', 'ENDED', 'CANCELLED', 'REFUNDED'];

/** 의뢰인과 프리랜서 중 어느 쪽이든 회원 ID가 일치하는 계약을 찾도록 Prisma 조회 조건을 만든다. */
export const participant = (userId: string) => ({
  OR: [{ clientId: userId }, { freelancerId: userId }],
});

/** 요청자가 참여한 계약의 양측 ID와 상태를 읽는다. 관계없는 사람에게는 존재하지 않는 대화와 같은 404를 돌려준다. */
async function conversation(tx: Tx, userId: string, id: string) {
  const contract = await tx.contract.findFirst({
    where: { id, ...participant(userId) },
    select: { id: true, clientId: true, freelancerId: true, status: true },
  });
  if (!contract) throw new AppError(404, '계약 대화를 찾을 수 없습니다.');
  return contract;
}

/** 참여 여부를 확인한 뒤 종료된 거래라면 409로 작성을 막고, 쓸 수 있는 대화라면 계약 정보를 반환한다. */
export async function assertChatOpen(tx: Tx, userId: string, id: string) {
  const contract = await conversation(tx, userId, id);
  if (closed.includes(contract.status))
    throw new AppError(409, '종료된 거래의 대화는 조회만 할 수 있습니다.');
  return contract;
}

/** 계약과 문의 대화 모두 최근 40건을 시간순으로 표시하고 나머지는 이전 대화로 넘긴다. */
export function messagePage<T extends { sequence: number }>(rows: T[]) {
  // 예를 들어 41~80번을 돌려주면 다음 요청은 before=41로 40번부터 거슬러 읽는다. 경계인 41번은 겹치지 않는다.
  const items = rows.slice(0, pageSize).reverse();
  return { items, nextBefore: rows.length > pageSize ? items[0].sequence : null };
}

/**
 * 지정한 순번 이전의 메시지와 양측의 마지막 읽음 위치를 조회한다.
 * 미확인 건수는 현재 페이지와 관계없이 본인이 읽은 순번 이후의 상대방 메시지만 센다.
 */
export function listMessages(userId: string, contractId: string, before?: number) {
  return withActor(userId, async (tx) => {
    const contract = await conversation(tx, userId, contractId);
    const rows = await tx.chatMessage.findMany({
      where: { contractId, ...(before && { sequence: { lt: before } }) },
      orderBy: { sequence: 'desc' },
      // 한 건을 더 읽어 앞 페이지가 있는지 확인한 뒤, 화면에는 최대 40건을 시간순으로 돌려준다.
      take: pageSize + 1,
      select: messageFields,
    });
    const positions = await tx.chatRead.findMany({ where: { contractId } });
    const readThrough = positions.find((p) => p.userId === userId)?.sequence ?? 0;
    const otherReadThrough = positions.find((p) => p.userId !== userId)?.sequence ?? 0;
    const unreadCount = await tx.chatMessage.count({
      where: { contractId, senderId: { not: userId }, sequence: { gt: readThrough } },
    });
    return {
      ...messagePage(rows),
      readThrough,
      otherReadThrough,
      unreadCount,
      readOnly: closed.includes(contract.status),
    };
  });
}

type FileData = { objectKey: string; contentType: string; size: number };

/**
 * 계약을 잠근 상태에서 마지막 메시지 순번에 1을 더해 저장한다. 첫 메시지는 1번이며 제안이나 파일도 연결할 수 있다.
 * 발송과 조건 제안이 같은 계약 행을 먼저 잠가야 두 요청이 동시에 같은 순번을 할당하지 않는다.
 */
export async function appendMessage(
  tx: Tx,
  senderId: string,
  contractId: string,
  input: MessageInput,
  attachment?: FileData,
  offerId?: string,
) {
  const latest = await tx.chatMessage.findFirst({
    where: { contractId },
    orderBy: { sequence: 'desc' },
    select: { sequence: true },
  });
  return tx.chatMessage.create({
    data: {
      senderId,
      contractId,
      ...input,
      sequence: (latest?.sequence ?? 0) + 1,
      offerId,
      ...(attachment && { attachment: { create: attachment } }),
    },
    select: messageFields,
  });
}

/**
 * 같은 계약·발신자·요청 ID를 다시 받으면 본문과 첨부 유무를 비교해 이전 메시지를 반환하거나 충돌을 알린다.
 * 새로 저장한 경우에만 트랜잭션을 마친 뒤 소켓으로 순번을 보낸다.
 */
export async function sendMessage(
  senderId: string,
  contractId: string,
  input: MessageInput,
  attachment?: FileData,
) {
  const result = await withActor(senderId, async (tx) => {
    // 마지막 순번을 동시에 읽고 같은 번호를 발급하는 일을 막기 위해 먼저 계약 행을 잠근다.
    await tx.$queryRaw`SELECT id FROM contracts WHERE id=${contractId} AND ${senderId} IN (client_id,freelancer_id) FOR UPDATE`;
    const contract = await conversation(tx, senderId, contractId);
    const previous = await tx.chatMessage.findUnique({
      where: { contractId_senderId_requestId: { contractId, senderId, requestId: input.requestId } },
      select: messageFields,
    });
    // 응답만 유실된 재전송은 이전 결과로 답할 수 있다. 새 메시지에 적용하는 종료 상태 검사는 그 뒤에 둔다.
    if (previous) {
      if (previous.text !== input.text || Boolean(attachment) !== Boolean(previous.attachment))
        throw new AppError(409, '다른 내용으로 사용한 발송 번호입니다.');
      return { contract, message: previous, created: false };
    }
    if (closed.includes(contract.status))
      throw new AppError(409, '종료된 거래의 대화는 조회만 할 수 있습니다.');
    const message = await appendMessage(tx, senderId, contractId, input, attachment);
    return { contract, message, created: true };
  });
  if (result.created) emitChat('chat:changed', result.contract, result.message.sequence);
  return result;
}

/** 해당 계약에 실제로 존재하는 메시지까지만 읽음으로 처리한다. 위치가 바뀌면 양측에 알리고 최종 순번을 반환한다. */
export async function markRead(userId: string, contractId: string, sequence: number) {
  const result = await withActor(userId, async (tx) => {
    const contract = await conversation(tx, userId, contractId);
    const message = await tx.chatMessage.findUnique({
      where: { contractId_sequence: { contractId, sequence } },
      select: { id: true },
    });
    if (!message) throw new AppError(400, '확인한 메시지를 찾을 수 없습니다.');
    // 다른 기기의 늦은 요청으로 이미 읽은 메시지가 미확인으로 돌아가지 않도록 더 큰 순번만 반영한다.
    const changed = await tx.$executeRaw`INSERT INTO chat_reads(contract_id,user_id,sequence)
      VALUES(${contractId},${userId},${sequence})
      ON CONFLICT(contract_id,user_id) DO UPDATE SET sequence=EXCLUDED.sequence
      WHERE chat_reads.sequence<EXCLUDED.sequence`;
    const position = await tx.chatRead.findUniqueOrThrow({
      where: { contractId_userId: { contractId, userId } },
    });
    return { contract, changed, readThrough: position.sequence };
  });
  if (result.changed) emitChat('chat:read', result.contract, result.readThrough);
  return { readThrough: result.readThrough };
}
