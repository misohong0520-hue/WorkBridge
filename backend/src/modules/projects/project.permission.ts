/*
 * modules/projects 폴더는 공고 작성과 게시, 모집 일정 관리, 검색·조회와 마감 처리를 담당한다.
 * 이 파일은 기본 프로필이 필요한 경로에 공통으로 적용할 Express 미들웨어를 제공한다.
 */

import type { RequestHandler } from 'express';

import { AppError } from '../../middleware/error.middleware.js';

/** 로그인 정보에 첫 활동이 등록돼 있으면 다음 단계로 넘긴다. 실제 게시나 지원에 필요한 세부 항목은 해당 서비스에서 확인한다. */
export const requireProfile: RequestHandler = (request, _response, next) => {
  if (!request.user?.role)
    throw new AppError(403, '기본 프로필을 먼저 등록해 주세요.', 'PROFILE_REQUIRED');
  next();
};
