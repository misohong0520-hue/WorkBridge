/*
 * modules/chat 폴더는 계약 전 문의와 계약 대화의 메시지·첨부·읽음 위치를 관리한다.
 * 이 파일은 문의 대상과 대화 순번, 중복 전송을 가려낼 요청 ID, 본문 길이를 검사한다.
 */

import { z } from 'zod';

import { idSchema } from '../contracts/contract.schema.js';

// 문의를 시작한 화면의 번호 하나만 받는다. 참여자 두 명은 로그인 정보와 해당 공고·지원서·프로필에서 찾는다.
export const inquirySchema = z.union([
  z.strictObject({ projectId: idSchema }),
  z.strictObject({ applicationId: idSchema }),
  z.strictObject({ freelancerId: idSchema }),
]);
export type InquiryInput = z.infer<typeof inquirySchema>;

// 순번은 문의나 계약 한 건마다 1부터 시작한다. 최댓값은 DB가 저장할 수 있는 32비트 정수의 상한이다.
const sequence = z.int().positive().max(2147483647);
export const listMessagesSchema = z.strictObject({
  before: z.coerce.number().int().positive().max(2147483647).optional(),
});
export const chatReadSchema = z.strictObject({ sequence });
export const createMessageSchema = z.strictObject({
  // 브라우저가 한 번의 전송에 한 번호를 부여한다. 응답을 못 받아 다시 보낼 때는 같은 번호를 써야 중복을 구별할 수 있다.
  requestId: z.uuidv4(),
  text: z.string().trim().min(1).max(2000),
});
// 첨부만 보내는 경우도 있어 일반 메시지와 달리 본문을 생략하거나 비워 둘 수 있다.
export const attachmentSchema = createMessageSchema.extend({
  text: z.string().trim().max(2000).optional(),
});
export type MessageInput = z.infer<typeof createMessageSchema>;
export type AttachmentInput = z.infer<typeof attachmentSchema>;
