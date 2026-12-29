/*
 * modules/projects 폴더는 공고 작성과 게시, 모집 일정 관리, 검색·조회와 마감 처리를 담당한다.
 * 이 파일은 비회원도 볼 수 있는 공고 조회와 기본 프로필이 필요한 공고 관리 경로를 구분한다. 지원·북마크·알림 라우터도 함께 연결한다.
 */

import { Router } from 'express';

import { optionalAuth, requireAuth } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { applicationRouter } from '../applications/application.route.js';
import { bookmarkRouter } from '../bookmarks/bookmark.route.js';
import { notificationRouter } from '../notifications/notification.route.js';
import {
  closeRecruitment,
  createDraft,
  editProject,
  listMyProjects,
  listProjects,
  publishDraft,
  removeProject,
  showProject,
} from './project.controller.js';
import { requireProfile } from './project.permission.js';
import { createProjectSchema, updateProjectSchema } from './project.schema.js';

export { startDeadlineJob } from './project.close.js';

export const marketRouter = Router();
const member = [requireAuth, requireProfile];

// 목록과 상세는 비회원도 열 수 있다. 로그인했다면 optionalAuth가 회원 정보를 넘겨 북마크 등 본인에게만 보일 값을 결정한다.
marketRouter.get('/projects', optionalAuth, listProjects);
marketRouter.get('/projects/:id', optionalAuth, showProject);
marketRouter.get('/me/projects', member, listMyProjects);
marketRouter.post('/projects', member, validate(createProjectSchema), createDraft);
marketRouter.patch('/projects/:id', member, validate(updateProjectSchema), editProject);
marketRouter.delete('/projects/:id', member, removeProject);
marketRouter.post('/projects/:id/publish', member, publishDraft);
marketRouter.post('/projects/:id/close', member, closeRecruitment);
marketRouter.use(applicationRouter, bookmarkRouter, notificationRouter);
