/*
 * modules/chat은 문의와 계약 당사자의 1대1 대화를 관리한다.
 * 이 파일은 두 종류의 대화 경로에 인증과 입력 검사, 파일 개수·크기·전송 횟수 제한을 연결한다.
 */

import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';

import { requireAuth } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { maxPortfolioFileBytes } from '../profile/portfolio.file.js';
import { requireProfile } from '../projects/project.permission.js';
import * as chat from './chat.controller.js';
import { attachmentSchema, chatReadSchema, createMessageSchema, inquirySchema } from './chat.schema.js';

export const chatRouter = Router();
const file = multer({
  limits: { fileSize: maxPortfolioFileBytes + 1, files: 1, fields: 2, fieldSize: 8192 },
});
// 대화 종류를 바꿔도 한 회원이 올릴 수 있는 파일 수는 분당 15개로 합산한다.
const limitUploads = rateLimit({ windowMs: 60_000, limit: 15, keyGenerator: (req) => req.user.id });
const member = [requireAuth, requireProfile];
const inquiry = chat.conversationHandlers('inquiry');
const contract = chat.conversationHandlers('contract');
const upload = [limitUploads, file.single('file'), validate(attachmentSchema)];

// 문의는 공고·지원서·프로필 중 한 곳에서만 시작한다. 메시지함은 로그인한 본인의 기록만 모은다.
chatRouter.get('/inbox', requireAuth, chat.inbox);
chatRouter.post('/inquiries', member, validate(inquirySchema), chat.start);
chatRouter.get('/inquiries/:id/messages', member, inquiry.history);
chatRouter.post('/inquiries/:id/messages', member, validate(createMessageSchema), inquiry.send);
chatRouter.patch('/inquiries/:id/messages/read', member, validate(chatReadSchema), inquiry.read);
chatRouter.post('/inquiries/:id/attachments', member, upload, inquiry.attach);
chatRouter.get('/inquiry-attachments/:id/file', member, inquiry.download);

// 기존 계약 대화는 기존 주소와 계약 당사자 검사 방식을 유지한다.
chatRouter.get('/contracts/:id/messages', requireAuth, contract.history);
chatRouter.post('/contracts/:id/messages', requireAuth, validate(createMessageSchema), contract.send);
chatRouter.patch('/contracts/:id/messages/read', requireAuth, validate(chatReadSchema), contract.read);
chatRouter.post('/contracts/:id/attachments', requireAuth, upload, contract.attach);
chatRouter.get('/attachments/:id/file', requireAuth, contract.download);
