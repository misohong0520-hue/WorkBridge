/*
 * modules/projects 폴더는 공고 작성과 게시, 모집 일정 관리, 검색·조회와 마감 처리를 담당한다.
 * 이 파일은 경로와 검색 조건을 검사하고 세션의 회원 정보를 조회·작성 서비스에 전달한 뒤 공고 처리 결과를 응답한다.
 */

import type { RequestHandler } from 'express';

import { closeProject } from './project.close.js';
import { getMyProjects, getProject, getProjects } from './project.query.js';
import { projectQuerySchema, resourceId } from './project.schema.js';
import { createProject, deleteProject, publishProject, updateProject } from './project.service.js';

/** 검색·정렬·페이지 조건을 검사하고 로그인했다면 회원 ID도 전달해 본인의 북마크 여부를 반영한다. */
export const listProjects: RequestHandler = async (request, response) => {
  const query = projectQuerySchema.parse(request.query);
  response.json(await getProjects(query, request.user?.id));
};

/** 세션의 회원 ID로 본인이 등록한 공고를 초안까지 포함해 조회한다. */
export const listMyProjects: RequestHandler = async (request, response) => {
  response.json(await getMyProjects(request.user!.id));
};

/** 공고 ID를 검증하고 로그인했다면 회원 ID도 전달해 열람 권한에 맞는 상세 정보를 반환한다. */
export const showProject: RequestHandler = async (request, response) => {
  const id = resourceId.parse(request.params.id);
  response.json(await getProject(id, request.user?.id));
};

/** 검증한 본문과 로그인한 회원의 ID로 초안을 생성하고 201 상태 코드와 함께 반환한다. */
export const createDraft: RequestHandler = async (request, response) => {
  response.status(201).json(await createProject(request.user!.id, request.body));
};

/** 경로의 공고 ID와 수정 항목을 전달한다. 소유권과 변경 가능 여부를 확인한 뒤 저장된 공고를 반환한다. */
export const editProject: RequestHandler = async (request, response) => {
  const id = resourceId.parse(request.params.id);
  response.json(await updateProject(request.user!.id, id, request.body));
};

/** 경로에서 공고 ID를 검사하고 로그인한 회원의 공고에 삭제 시각을 남긴 뒤 해당 ID를 반환한다. */
export const removeProject: RequestHandler = async (request, response) => {
  const id = resourceId.parse(request.params.id);
  response.json(await deleteProject(request.user!.id, id));
};

/** 본인 초안의 게시를 요청하고 시작일에 따라 예약 또는 모집 중으로 바뀐 공고를 반환한다. */
export const publishDraft: RequestHandler = async (request, response) => {
  const id = resourceId.parse(request.params.id);
  response.json(await publishProject(request.user!.id, id));
};

/** 의뢰인이 선택한 공고의 ID를 검사하고 수동 마감 처리가 끝난 공고를 반환한다. */
export const closeRecruitment: RequestHandler = async (request, response) => {
  const id = resourceId.parse(request.params.id);
  response.json(await closeProject(request.user!.id, id));
};
