/*
 * modules/applications 폴더는 공고별 지원서 접수와 의뢰인의 선정·거절을 담당한다.
 * 이 파일은 인증과 프로필 확인을 공통으로 적용하고 지원서 제출과 거절 요청에 각각 알맞은 입력 검사를 연결한다.
 */

import { Router } from 'express';

import { requireAuth } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { requireProfile } from '../projects/project.permission.js';
import {
  applyForProject,
  declineApplicant,
  listApplications,
  listMyApplications,
  selectApplicant,
} from './application.controller.js';
import { applicationSchema, rejectionSchema } from './application.schema.js';

export const applicationRouter = Router();
// 배열의 왼쪽부터 로그인과 프로필을 차례로 검사한다. 하나라도 통과하지 못하면 뒤의 처리 함수는 실행되지 않는다.
const member = [requireAuth, requireProfile];

// 공고 경로의 id는 공고를 가리키며, 아래 수락·거절 경로의 id는 지원서 한 건을 가리킨다.
applicationRouter.get('/projects/:id/applications', member, listApplications);
applicationRouter.post(
  '/projects/:id/applications',
  member,
  validate(applicationSchema),
  applyForProject,
);
applicationRouter.get('/me/applications', member, listMyApplications);
applicationRouter.post('/applications/:id/accept', member, selectApplicant);
applicationRouter.post('/applications/:id/reject', member, validate(rejectionSchema), declineApplicant);
