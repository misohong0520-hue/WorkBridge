/*
 * modules/applications 폴더는 공고별 지원서 접수와 의뢰인의 선정·거절을 담당한다.
 * 이 파일은 경로의 공고·지원서 ID와 로그인 정보를 서비스에 넘기고 결과를 HTTP 응답으로 보낸다.
 */

import type { RequestHandler } from 'express';

import { resourceId } from '../projects/project.schema.js';
import { getMyApplications, getProjectApplications } from './application.query.js';
import { acceptApplication, rejectApplication, submitApplication } from './application.service.js';

/** 경로에서 공고 ID를 확인하고, 로그인한 회원의 지원서가 새로 저장되면 201과 지원 내용을 보낸다. */
export const applyForProject: RequestHandler = async (request, response) => {
  // requireAuth가 세션으로 확인한 회원을 request.user에 넣는다. 지원자 ID는 본인이 보낸 본문에서 받지 않는다.
  const projectId = resourceId.parse(request.params.id);
  response.status(201).json(await submitApplication(request.user!.id, projectId, request.body));
};

/** 공고 ID와 요청자 ID를 함께 넘겨 소유권 확인을 거친 지원자 목록을 반환한다. */
export const listApplications: RequestHandler = async (request, response) => {
  const projectId = resourceId.parse(request.params.id);
  response.json(await getProjectApplications(request.user!.id, projectId));
};

/** 세션의 회원 ID로 본인이 제출한 지원서와 각 지원 결과를 조회한다. */
export const listMyApplications: RequestHandler = async (request, response) => {
  response.json(await getMyApplications(request.user!.id));
};

/** 지원서 ID로 한 명을 선정하고, 화면에서 협상을 시작할 수 있도록 생성된 계약 ID를 돌려준다. */
export const selectApplicant: RequestHandler = async (request, response) => {
  const id = resourceId.parse(request.params.id);
  response.json(await acceptApplication(request.user!.id, id));
};

/** 의뢰인이 선택한 지원서 ID와 선택 입력한 거절 사유를 전달하고 변경된 지원서를 반환한다. */
export const declineApplicant: RequestHandler = async (request, response) => {
  const id = resourceId.parse(request.params.id);
  response.json(await rejectApplication(request.user!.id, id, request.body.reason));
};
