/*
 * modules/chat은 계약 전 문의부터 계약 대화까지 당사자 사이의 메시지를 관리한다.
 * 이 파일은 주소에 맞는 서비스에 요청을 전달하고, 전송·읽음·파일 응답을 브라우저로 보낸다.
 */

import type { RequestHandler } from 'express';

import { idSchema } from '../contracts/contract.schema.js';
import { type ConversationKind, getAttachment, sendAttachment } from './attachment.service.js';
import { listMessagesSchema } from './chat.schema.js';
import { listMessages, markRead, sendMessage } from './chat.service.js';
import { getInbox } from './inbox.service.js';
import { openInquiry } from './inquiry.service.js';
import { listInquiryMessages, readInquiry, sendInquiryMessage } from './inquiry-message.service.js';

/** 본인의 문의와 계약 대화를 합친 목록과 안 읽은 메시지 총수를 보낸다. */
export const inbox: RequestHandler = async (req, res) => {
  res.json(await getInbox(req.user.id));
};

/** 세 진입점 중 하나를 검증한 뒤 새로 만들거나 다시 찾은 문의 번호만 보낸다. */
export const start: RequestHandler = async (req, res) => {
  res.json(await openInquiry(req.user.id, req.body));
};

/** 서버가 등록한 경로에 따라 조회·발송·읽음 서비스를 선택한다. 요청 본문으로 대화 종류를 바꿀 수 없다. */
export function conversationHandlers(kind: ConversationKind) {
  const list = kind === 'inquiry' ? listInquiryMessages : listMessages;
  const post = kind === 'inquiry' ? sendInquiryMessage : sendMessage;
  const updateRead = kind === 'inquiry' ? readInquiry : markRead;

  /** before가 없으면 최근 대화부터, 있으면 해당 순번보다 앞선 대화부터 읽는다. */
  const history: RequestHandler = async (req, res) => {
    const { before } = listMessagesSchema.parse(req.query);
    res.json(await list(req.user.id, idSchema.parse(req.params.id), before));
  };

  /** 새 메시지는 201, 같은 발송 요청을 다시 받아 기존 메시지를 반환하면 200으로 응답한다. */
  const send: RequestHandler = async (req, res) => {
    const { created, message } = await post(req.user.id, idSchema.parse(req.params.id), req.body);
    res.status(created ? 201 : 200).json(message);
  };

  /** 첨부도 일반 메시지처럼 같은 요청을 한 번만 저장한다. */
  const attach: RequestHandler = async (req, res) => {
    const { created, message } = await sendAttachment(
      kind,
      req.user.id,
      idSchema.parse(req.params.id),
      req.body,
      req.file,
    );
    res.status(created ? 201 : 200).json(message);
  };

  /** 본인이 확인한 마지막 순번을 전달하고 서버에 실제 저장된 읽음 위치를 반환한다. */
  const read: RequestHandler = async (req, res) => {
    res.json(await updateRead(req.user.id, idSchema.parse(req.params.id), req.body.sequence));
  };

  /** 비공개 S3는 짧게 유효한 주소로 이동하고, 로컬에서는 파일의 내용을 직접 전달한다. */
  const download: RequestHandler = async (req, res) => {
    const { inline, contentType, body } = await getAttachment(
      kind,
      req.user.id,
      idSchema.parse(req.params.id),
      req.query.preview === '1',
    );
    res.set('Cache-Control', 'private, no-store');
    if (typeof body === 'string') return res.redirect(body);
    if (inline) res.set('Content-Disposition', 'inline');
    else res.attachment('chat.' + contentType.split('/')[1]);
    res.type(contentType).send(body);
  };

  return { history, send, attach, read, download };
}
