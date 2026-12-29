/*
 * modules/chat은 대화 당사자와 전송 순서, 읽음 위치를 관리한다.
 * 이 파일은 계약이 없는 문의의 메시지만 저장하며 계약·지원서·결제 상태는 바꾸지 않는다.
 */

import type { InquiryMessage } from '../../generated/prisma/client.js';
import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { emitInquiry } from '../../realtime/notification.socket.js';
import { assertOpen, lockProject } from '../projects/project.lock.js';
import type { MessageInput } from './chat.schema.js';
import { messagePage, pageSize } from './chat.service.js';
import { inquiryRoom } from './inquiry.service.js';

type FileData = { objectKey: string; contentType: string; size: number; fileHash: string };

/** 첨부 다운로드에는 메시지 번호만 사용한다. 비공개 파일 경로나 파일 지문은 응답에 넣지 않는다. */
function presentMessage(row: InquiryMessage) {
  const { id, senderId, text, sequence, createdAt, contentType, size } = row;
  return {
    id,
    senderId,
    text,
    sequence,
    createdAt,
    offerId: null,
    attachment: contentType && size ? { id, contentType, size } : null,
  };
}

/** 선택한 순번 이전의 메시지를 읽되, 안 읽은 수는 현재 페이지에 관계없이 대화 전체에서 계산한다. */
export function listInquiryMessages(userId: string, inquiryId: string, before?: number) {
  return withActor(userId, async (tx) => {
    const { counterpart, project, readOnly } = await inquiryRoom(tx, userId, inquiryId);
    const rows = await tx.inquiryMessage.findMany({
      where: { inquiryId, sequence: { lt: before } },
      orderBy: { sequence: 'desc' },
      take: pageSize + 1,
    });
    const positions = await tx.inquiryRead.findMany({ where: { inquiryId } });
    const readThrough = positions.find((p) => p.userId === userId)?.sequence ?? 0;
    const otherReadThrough = positions.find((p) => p.userId === counterpart.id)?.sequence ?? 0;
    const unreadCount = await tx.inquiryMessage.count({
      where: { inquiryId, senderId: counterpart.id, sequence: { gt: readThrough } },
    });
    return {
      ...messagePage(rows.map(presentMessage)),
      counterpart,
      project,
      readOnly,
      readThrough,
      otherReadThrough,
      unreadCount,
    };
  });
}

/** 같은 문의에서 한 번에 한 메시지만 번호를 받는다. 이전 요청을 그대로 다시 보내면 최초 결과를 돌려준다. */
export async function sendInquiryMessage(
  senderId: string,
  inquiryId: string,
  input: MessageInput,
  file?: FileData,
) {
  const result = await withActor(senderId, async (tx) => {
    const room = await inquiryRoom(tx, senderId, inquiryId);
    // 계약이 없으므로 문의 번호로 트랜잭션 잠금을 잡는다. 권한을 먼저 확인해 당사자만 기다리게 한다.
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(20261222, hashtext(${inquiryId}))`;
    const previous = await tx.inquiryMessage.findUnique({
      where: { inquiryId_senderId_requestId: { inquiryId, senderId, requestId: input.requestId } },
    });
    if (previous) {
      if (previous.text !== input.text || previous.fileHash !== (file?.fileHash ?? null))
        throw new AppError(409, '다른 내용으로 사용한 발송 번호입니다.');
      return { room, message: presentMessage(previous), created: false };
    }
    // 파일을 올리는 사이 공고가 마감되거나 지원자가 선정될 수 있어 저장 직전에 다시 확인한다.
    if (room.readOnly) throw new AppError(409, '모집이 끝난 공고의 문의는 읽기만 가능합니다.');
    if (room.project) {
      const { project, now } = await lockProject(tx, room.project.id);
      assertOpen(project, now);
    }
    const latest = await tx.inquiryMessage.findFirst({
      where: { inquiryId },
      orderBy: { sequence: 'desc' },
      select: { sequence: true },
    });
    const message = await tx.inquiryMessage.create({
      data: { inquiryId, senderId, ...input, ...file, sequence: (latest?.sequence ?? 0) + 1 },
    });
    return { room, message: presentMessage(message), created: true };
  });
  if (result.created) emitInquiry('inquiry:changed', result.room, result.message.sequence);
  return result;
}

/** 실제 존재하는 메시지만 읽음 처리한다. 다른 기기에서 늦게 보낸 작은 순번은 무시한다. */
export async function readInquiry(userId: string, inquiryId: string, sequence: number) {
  const result = await withActor(userId, async (tx) => {
    const room = await inquiryRoom(tx, userId, inquiryId);
    const message = await tx.inquiryMessage.findUnique({
      where: { inquiryId_sequence: { inquiryId, sequence } },
      select: { id: true },
    });
    if (!message) throw new AppError(400, '확인한 메시지를 찾을 수 없습니다.');
    const changed = await tx.$executeRaw`
      INSERT INTO inquiry_reads(inquiry_id,user_id,sequence) VALUES (${inquiryId},${userId},${sequence})
      ON CONFLICT (inquiry_id,user_id) DO UPDATE SET sequence=EXCLUDED.sequence
      WHERE inquiry_reads.sequence<EXCLUDED.sequence`;
    const position = await tx.inquiryRead.findUniqueOrThrow({
      where: { inquiryId_userId: { inquiryId, userId } },
    });
    return { room, changed, readThrough: position.sequence };
  });
  if (result.changed) emitInquiry('inquiry:read', result.room, result.readThrough);
  return { readThrough: result.readThrough };
}
