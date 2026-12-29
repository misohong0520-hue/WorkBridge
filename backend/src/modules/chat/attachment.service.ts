/*
 * modules/chat 폴더는 문의와 계약 대화, 첨부 파일, 읽음 위치를 관리한다.
 * 이 파일은 파일을 메시지에 연결하고 대화 참여 여부를 확인한 뒤 미리보기나 다운로드를 제공한다.
 */

import { createHash } from 'node:crypto';

import { download, upload } from '../../integrations/s3/s3.client.js';
import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { validatePortfolioFile } from '../profile/portfolio.file.js';
import type { AttachmentInput } from './chat.schema.js';
import { assertChatOpen, participant, sendMessage } from './chat.service.js';
import { inquiryParticipant, inquiryRoom } from './inquiry.service.js';
import { sendInquiryMessage } from './inquiry-message.service.js';

export type ConversationKind = 'inquiry' | 'contract';

/**
 * 대화가 열려 있는지와 파일 형식을 확인한 뒤 저장소에 올리고 메시지에 연결한다.
 * 재전송으로 기존 메시지가 반환되거나 DB 저장에 실패하면 이번에 올린 파일을 정리한다.
 */
export async function sendAttachment(
  kind: ConversationKind,
  userId: string,
  roomId: string,
  input: AttachmentInput,
  file?: Express.Multer.File,
) {
  if (!file) throw new AppError(400, '대화에 첨부할 파일이 필요합니다.');
  // 권한을 확인하는 동안에만 DB 연결을 사용한다. 업로드가 끝난 뒤 메시지를 저장할 때 모집 상태를 다시 검사한다.
  await withActor(userId, async (tx) => {
    if (kind === 'contract') return assertChatOpen(tx, userId, roomId);
    const room = await inquiryRoom(tx, userId, roomId);
    if (room.readOnly) throw new AppError(409, '모집이 끝난 공고의 문의는 읽기만 가능합니다.');
  });
  const valid = await validatePortfolioFile(file);
  const stored = await upload(valid, 'chat');
  /** 사용하지 않은 파일을 지운다. 삭제 실패는 경고로 남겨 원래의 전송 결과나 오류를 유지한다. */
  const discard = () =>
    stored.discard().catch(() => console.warn('저장 실패한 채팅 첨부 정리가 필요합니다.'));
  try {
    const message = { requestId: input.requestId, text: input.text ?? '' };
    const attachment = { ...stored.fields, size: file.size };
    // 같은 번호로 다른 파일을 다시 보내는 경우를 구별하기 위해 문의에는 파일 내용의 지문을 남긴다.
    const result =
      kind === 'inquiry'
        ? await sendInquiryMessage(userId, roomId, message, {
            ...attachment,
            fileHash: createHash('sha256').update(valid.body).digest('hex'),
          })
        : await sendMessage(userId, roomId, message, attachment);
    // 같은 요청을 재전송하면 이미 저장된 메시지가 이전 파일을 계속 가리킨다. 방금 올린 복사본만 지운다.
    if (!result.created) await discard();
    return result;
  } catch (error) {
    await discard();
    throw error;
  }
}

/** 대화 참여자가 볼 수 있는 첨부만 찾는다. 이미지 미리보기 요청일 때만 브라우저 안에서 열도록 표시한다. */
export async function getAttachment(
  kind: ConversationKind,
  userId: string,
  id: string,
  preview: boolean,
) {
  const record = await withActor(userId, async (tx) => {
    const select = { objectKey: true, contentType: true } as const;
    if (kind === 'inquiry') {
      return tx.inquiryMessage.findFirst({
        where: { id, inquiry: inquiryParticipant(userId) },
        select,
      });
    }
    return tx.chatAttachment.findFirst({
      where: { id, message: { contract: participant(userId) } },
      select,
    });
  });
  if (!record?.objectKey || !record.contentType)
    throw new AppError(404, '첨부 파일을 찾을 수 없습니다.');
  const inline = preview && record.contentType.startsWith('image/');
  return {
    inline,
    contentType: record.contentType,
    body: await download(record.objectKey, 'chat', inline),
  };
}
