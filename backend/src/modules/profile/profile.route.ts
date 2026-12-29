/*
 * modules/profile 폴더는 회원의 기본 정보와 활동별 공개 프로필, 사진·포트폴리오를 관리하고 프리랜서 검색을 제공한다.
 * 이 파일은 내 정보 변경과 공개 프로필 조회를 구분하고, 사진과 작업물의 등록 자격을 확인한 뒤 파일 수와 크기를 제한한다.
 */

import { Router } from 'express';
import multer from 'multer';

import { optionalAuth, requireAuth } from '../../middleware/auth.middleware.js';
import { AppError } from '../../middleware/error.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { moderationRouter } from '../moderation/moderation.route.js';
import { getAvatar, postAvatar } from './avatar.controller.js';
import { maxPortfolioFileBytes } from './portfolio.file.js';
import * as handler from './profile.controller.js';
import {
  onboardingSchema,
  portfolioSchema,
  portfolioVisibilitySchema,
  profileSchema,
} from './profile.schema.js';
export const profileRouter = Router();
profileRouter.use(moderationRouter);
// Multer는 한도에 도달한 순간 요청을 거절하므로 초과한 첫 바이트에서 중단한다.
const attachment = multer({
  limits: { fileSize: maxPortfolioFileBytes + 1, files: 1, fields: 4, fieldSize: 8192 },
});
profileRouter.get('/me', requireAuth, handler.getMe);
profileRouter.post('/me/profile', requireAuth, validate(onboardingSchema), handler.createProfile);
profileRouter.patch('/me/profile', requireAuth, validate(profileSchema), handler.editProfile);
profileRouter.get('/avatars/:id', getAvatar);
profileRouter.get('/clients/:id', handler.getClient);
profileRouter.get('/freelancers', handler.listFreelancers);
profileRouter.get('/freelancers/:id', handler.getFreelancer);
// 사진과 작업물은 기본 프로필이 있어야 저장할 수 있다. 파일을 읽거나 저장소에 올리기 전에 두 경로 모두 확인한다.
profileRouter.use(['/me/avatar', '/me/portfolio'], requireAuth, (req, _res, next) => {
  if (!req.user.role) throw new AppError(403, '기본 프로필을 먼저 등록해 주세요.');
  next();
});
profileRouter.post('/me/avatar', attachment.single('file'), postAvatar);
profileRouter.post(
  '/me/portfolio',
  attachment.single('file'),
  validate(portfolioSchema),
  handler.addPortfolio,
);
profileRouter.patch('/me/portfolio/:id', validate(portfolioVisibilitySchema), handler.updateVisibility);
// 공개 작업물은 비회원도 열 수 있다. 로그인 정보가 있으면 비공개 작업물의 소유자인지도 서비스에서 확인한다.
profileRouter.get('/portfolio/:id/file', optionalAuth, handler.getFile);
