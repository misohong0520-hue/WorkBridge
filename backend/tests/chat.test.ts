/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 대화 입력 규칙을 검증한다. 재전송 식별자와 읽음 위치, 과거 메시지 조회 기준이 유효한지 확인한다.
 */

import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  chatReadSchema,
  createMessageSchema,
  listMessagesSchema,
} from '../src/modules/chat/chat.schema.js';

describe('계약 대화 요청 검증', () => {
  it('메시지마다 재시도에 쓸 식별자가 필요하다', () => {
    const requestId = randomUUID();
    expect(createMessageSchema.parse({ requestId, text: ' 안녕하세요! ' })).toEqual({
      requestId,
      text: '안녕하세요!',
    });
    expect(createMessageSchema.safeParse({ text: '같은 메시지' }).success).toBe(false);
  });

  it.each([
    { text: ' ' },
    { text: '가'.repeat(2001) },
    { senderId: 'other' },
    { offerId: 'fake' },
    { sequence: 1 },
    { attachmentId: 'other' },
  ])('빈 본문·위조 필드를 거절한다 %j', (override) => {
    expect(
      createMessageSchema.safeParse({ requestId: randomUUID(), text: '문의', ...override }).success,
    ).toBe(false);
  });

  it('유효한 읽음 위치와 과거 페이지 커서만 받는다', () => {
    expect(chatReadSchema.safeParse({ sequence: 0 }).success).toBe(false);
    expect(chatReadSchema.safeParse({ sequence: 2, userId: 'other' }).success).toBe(false);
    // URL의 before는 문자열로 도착한다. 저장된 메시지 순번과 비교하려면 양의 정수로 변환되어야 한다.
    expect(listMessagesSchema.parse({ before: '42' })).toEqual({ before: 42 });
    expect(listMessagesSchema.safeParse({ before: '0' }).success).toBe(false);
  });
});
