/*
 * modules/bookmarks 폴더는 회원이 저장한 공고와 개인별·공고별 추천 목록을 관리한다.
 * 이 파일은 세션과 경로에서 조회 기준을 읽어 북마크 변경 결과나 공고 목록으로 응답한다.
 */

import type { RequestHandler } from 'express';

import { resourceId } from '../projects/project.schema.js';
import { deleteBookmark, getBookmarks, saveBookmark } from './bookmark.service.js';
import { getRecommendations } from './recommendation.service.js';

/** 로그인한 회원이 저장한 공고를 최근에 저장한 순서대로 반환한다. */
export const listBookmarks: RequestHandler = async (request, response) => {
  response.json(await getBookmarks(request.user!.id));
};

/** 로그인한 회원의 프로필을 기준으로 추천 공고와 추천 이유를 조회한다. */
export const listRecommendations: RequestHandler = async (request, response) => {
  response.json(await getRecommendations(request.user!.id));
};

/** 경로의 공고를 기준으로 비슷한 공고를 찾는다. 로그인했다면 본인 공고와 지원한 공고를 걸러낼 ID도 보낸다. */
export const listRelated: RequestHandler = async (request, response) => {
  const projectId = resourceId.parse(request.params.id);
  response.json(await getRecommendations(request.user?.id, projectId));
};

/** 공고 ID를 검사한 뒤 세션 사용자에게 북마크를 추가하고 저장 여부를 반환한다. */
export const addBookmark: RequestHandler = async (request, response) => {
  const id = resourceId.parse(request.params.projectId);
  response.json(await saveBookmark(request.user!.id, id));
};

/** 공고 ID와 사용자 ID가 모두 일치하는 북마크를 해제하고 변경된 표시 상태를 보낸다. */
export const removeBookmark: RequestHandler = async (request, response) => {
  const id = resourceId.parse(request.params.projectId);
  response.json(await deleteBookmark(request.user!.id, id));
};
