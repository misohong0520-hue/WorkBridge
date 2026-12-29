/*
 * modules/bookmarks 폴더는 회원이 저장한 공고와 개인별·공고별 추천 목록을 관리한다.
 * 이 파일은 비회원도 가능한 연관 공고 조회와 로그인·프로필이 필요한 북마크 및 개인 추천 경로를 구분한다.
 */

import { Router } from 'express';

import { optionalAuth, requireAuth } from '../../middleware/auth.middleware.js';
import { requireProfile } from '../projects/project.permission.js';
import {
  addBookmark,
  listBookmarks,
  listRecommendations,
  listRelated,
  removeBookmark,
} from './bookmark.controller.js';

export const bookmarkRouter = Router();
const member = [requireAuth, requireProfile];

bookmarkRouter.get('/projects/:id/related', optionalAuth, listRelated);
bookmarkRouter.put('/bookmarks/:projectId', member, addBookmark);
bookmarkRouter.delete('/bookmarks/:projectId', member, removeBookmark);
bookmarkRouter.get('/me/bookmarks', member, listBookmarks);
bookmarkRouter.get('/me/recommendations', member, listRecommendations);
