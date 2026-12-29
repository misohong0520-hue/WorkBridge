/*
 * openapi는 API 입력과 응답을 문서화한다. 화면에서 쓰는 API 타입도 이 규격에서 만든다.
 * 메시지함, 계약 전 문의, 계약 대화와 참여자만 볼 수 있는 파일의 통신 규격을 관리한다.
 */

import { z } from 'zod';

import {
  attachmentSchema,
  chatReadSchema,
  createMessageSchema,
  inquirySchema,
  listMessagesSchema,
} from '../modules/chat/chat.schema.js';
import { idSchema as id } from '../modules/contracts/contract.schema.js';
import { endpoint, person, timestamp } from './registry.js';

const participants = {
  counterpart: person,
  project: z.object({ id, title: z.string() }).nullable(),
};
const unreadCount = z.int().nonnegative();
const inbox = z
  .object({
    unreadCount,
    items: z.array(
      z.object({
        ...participants,
        kind: z.enum(['INQUIRY', 'CONTRACT']),
        id,
        lastMessage: z.string(),
        updatedAt: timestamp,
        unreadCount,
      }),
    ),
  })
  .meta({ id: 'Inbox' });
const message = z
  .object({
    id,
    senderId: id,
    sequence: z.int().positive(),
    text: z.string(),
    offerId: id.nullable(),
    createdAt: timestamp,
    attachment: z.object({ id, contentType: z.string(), size: z.int().positive() }).nullable(),
  })
  .meta({ id: 'ChatMessage' });
const page = z
  .object({
    items: message.array(),
    nextBefore: z.int().positive().nullable(),
    readThrough: z.int().nonnegative(),
    otherReadThrough: z.int().nonnegative(),
    unreadCount,
    readOnly: z.boolean(),
  })
  .meta({ id: 'ChatPage' });
const repeat = {
  200: { description: '이전에 전송한 메시지', content: { 'application/json': { schema: message } } },
};
const inquiryPage = page.extend(participants).meta({ id: 'InquiryPage' });

/** 메시지함은 사용자별로 합치고 계약 전 문의와 계약 대화의 내역은 각각의 주소에서 가져온다. */
export function registerChat() {
  endpoint({
    tag: '메시지함',
    method: 'get',
    path: '/inbox',
    summary: '내 문의와 계약 대화를 최근 메시지순으로 조회하고 안 읽은 상대 메시지를 합산',
    result: inbox,
  });
  endpoint({
    tag: '계약 전 문의',
    method: 'post',
    path: '/inquiries',
    summary:
      '기본 프로필 등록 후 모집 공고·프리랜서 프로필·검토 중인 지원서에서 1대1 문의 시작 또는 재개',
    body: inquirySchema,
    result: z.object({ id }),
  });
  registerConversation(false);
  registerConversation(true);
}

/** 두 종류의 대화가 같은 방식으로 페이지를 읽고 메시지와 파일을 주고받도록 한 곳에서 정의한다. */
function registerConversation(inquiry: boolean) {
  const chat = { tag: inquiry ? '계약 전 문의' : '계약 대화', params: z.object({ id }) };
  const root = inquiry ? '/inquiries/{id}' : '/contracts/{id}';
  const path = root + '/messages';
  endpoint({
    ...chat,
    method: 'get',
    path,
    summary: '대화 당사자만 최근 메시지와 이전 내역을 40건씩 조회',
    query: listMessagesSchema,
    result: inquiry ? inquiryPage : page,
  });
  endpoint({
    ...chat,
    method: 'post',
    path,
    summary: '메시지 전송과 재전송 중복 제거',
    body: createMessageSchema,
    result: message,
    success: 201,
    responses: repeat,
  });
  endpoint({
    ...chat,
    method: 'patch',
    path: path + '/read',
    summary: '확인한 메시지까지 읽음 갱신',
    body: chatReadSchema,
    result: z.object({ readThrough: z.int() }),
  });
  endpoint({
    ...chat,
    method: 'post',
    path: root + '/attachments',
    summary: '5 MiB 이하 이미지 또는 PDF 메시지 전송',
    description:
      'PNG·JPEG·WebP는 이미지 본문을 읽을 수 있어야 합니다. 손상된 이미지는 저장 전에 400 BAD_FILE로 거절합니다.',
    requestBody: {
      required: true,
      content: {
        'multipart/form-data': {
          schema: attachmentSchema.extend({ file: z.string().meta({ format: 'binary' }) }),
        },
      },
    },
    result: message,
    success: 201,
    responses: repeat,
  });
  endpoint({
    ...chat,
    method: 'get',
    path: inquiry ? '/inquiry-attachments/{id}/file' : '/attachments/{id}/file',
    query: z.object({ preview: z.literal('1').optional() }),
    summary: '대화 당사자만 첨부 다운로드 또는 이미지 미리보기',
    responses: {
      200: { description: '로컬 비공개 파일' },
      302: { description: '만료되는 비공개 S3 주소' },
    },
  });
}
