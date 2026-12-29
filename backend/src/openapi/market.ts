/*
 * openapi는 API 입력과 응답을 문서화한다. 화면에서 쓰는 API 타입도 이 규격에서 만든다.
 * 공고 검색의 일치 조건부터 지원 결정과 마감 알림까지 화면에서 필요한 마켓 API 규격을 정의한다.
 */

import { z } from 'zod';

import { applicationSchema, rejectionSchema } from '../modules/applications/application.schema.js';
import {
  createProjectSchema,
  projectQuerySchema,
  resourceId,
  updateProjectSchema,
} from '../modules/projects/project.schema.js';
import { endpoint, person, timestamp } from './registry.js';

const id = resourceId;
const params = z.object({ id });
const status = z.enum([
  'DRAFT',
  'SCHEDULED',
  'OPEN',
  'MATCHED',
  'IN_PROGRESS',
  'COMPLETED',
  'CLOSED',
  'CANCELLED',
  'REFUNDED',
]);
const project = z
  .object({
    ...createProjectSchema.shape,
    skills: z.array(z.string()),
    deadline: timestamp,
    startsAt: timestamp.nullable(),
    id,
    ownerId: z.string(),
    owner: person,
    version: z.int().positive(),
    createdAt: timestamp,
    status,
    applicationCount: z.int().nonnegative(),
    isBookmarked: z.boolean(),
    recommendationReasons: z.array(z.string()).optional(),
    contractId: z.string().nullable(),
  })
  .meta({ id: 'Project' });

const projectPage = z
  .object({
    items: z.array(project),
    total: z.int().nonnegative(),
  })
  .meta({ id: 'ProjectPage' });

const application = z
  .object({
    ...applicationSchema.shape,
    id,
    projectId: id,
    freelancerId: z.string(),
    freelancer: person,
    project: z.object({ id, title: z.string(), status }),
    status: z.enum(['PENDING', 'ACCEPTED', 'REJECTED']),
    rejectionReason: z.string().nullable(),
    contractId: z.string().nullable(),
    createdAt: timestamp,
  })
  .meta({ id: 'Application' });

const notification = z
  .object({
    id,
    type: z.string(),
    title: z.string(),
    message: z.string(),
    link: z.string(),
    readAt: timestamp.nullable(),
    createdAt: timestamp,
  })
  .meta({ id: 'Notification' });
const projects = { tag: '프로젝트', path: '/projects' };
const detail = { tag: projects.tag, path: '/projects/{id}', params };

/** 프로젝트, 북마크, 추천, 지원, 알림 문서를 묶어 OpenAPI 생성 시 빠짐없이 등록한다. */
export function registerMarket() {
  registerProjects();
  registerBookmarks();
  registerRecommendations();
  registerApplications();
  registerNotifications();
}

/** 공고 목록의 검색 조건과 상세 정보, 작성·수정·삭제, 게시·마감 및 내 공고 조회를 정의한다. */
function registerProjects() {
  endpoint({
    ...projects,
    method: 'get',
    summary: '공개 공고 검색, 한국 시간 마감일 범위와 모집 상태별 최대 10건',
    description:
      '분야와 기술은 이름 전체를 비교합니다. 검색어는 제목·설명·기술의 일부와도 일치합니다. 대소문자를 구분하지 않고 특수 문자는 그대로 찾습니다. 공백 예산은 생략하고 0원은 적용합니다. 목록과 전체 건수는 같은 시점을 기준으로 합니다.',
    public: true,
    query: projectQuerySchema,
    result: projectPage,
  });
  endpoint({
    ...projects,
    method: 'post',
    summary: '의뢰인 초안 작성',
    success: 201,
    body: createProjectSchema.meta({ id: 'CreateProject' }),
    result: project,
  });
  endpoint({
    ...detail,
    method: 'get',
    summary: '공고 상세, 초안은 소유자만',
    public: true,
    result: project,
  });
  endpoint({
    ...detail,
    method: 'patch',
    summary: '내 공고 수정, 첫 지원 후 예산·마감일 변경 금지',
    body: updateProjectSchema.meta({ id: 'UpdateProject' }),
    result: project,
  });
  endpoint({
    ...detail,
    method: 'delete',
    summary: '지원 이력이 없는 내 공고 소프트 삭제',
    result: params,
  });
  endpoint({
    ...detail,
    method: 'post',
    path: detail.path + '/publish',
    summary: '내 초안 즉시 게시 또는 한국 시간 자정 모집 예약',
    result: project,
  });
  endpoint({
    ...detail,
    method: 'post',
    path: detail.path + '/close',
    summary: '내 공고 마감, 대기 지원 거절 및 기존 거절자를 포함한 전체 지원자에게 알림',
    result: project,
  });
  endpoint({
    ...projects,
    method: 'get',
    path: '/me/projects',
    summary: '내 공고 목록',
    result: project.array(),
  });
}

/** 프로젝트 ID로 저장 여부를 바꾸는 요청과 내 북마크 목록의 응답을 등록한다. */
function registerBookmarks() {
  const bookmark = {
    tag: '북마크',
    path: '/bookmarks/{projectId}',
    params: z.object({ projectId: id }),
    result: z.object({ isBookmarked: z.boolean() }),
  };
  endpoint({
    ...bookmark,
    method: 'put',
    summary: '기본 프로필이 있는 회원이 다른 회원의 공개 공고 저장',
  });
  endpoint({ ...bookmark, method: 'delete', summary: '기본 프로필이 있는 회원이 본인 북마크 해제' });
  endpoint({
    method: 'get',
    tag: bookmark.tag,
    path: '/me/bookmarks',
    summary: '기본 프로필이 있는 회원의 내 북마크 목록',
    result: project.array(),
  });
}

/** 로그인한 회원을 위한 추천과 현재 공고 기준 유사 공고 추천을 구분한다. */
function registerRecommendations() {
  endpoint({
    ...projects,
    method: 'get',
    path: '/me/recommendations',
    summary: '기본 프로필을 등록한 회원에게 분야·기술·경력·예산에 맞는 모집 공고 최대 10건 추천',
    result: project
      .array()
      .max(10)
      .describe(
        '첫 활동에 관계없이 이용할 수 있다. 일반 회원에게는 개인 지원이 가능한 마켓 공고도 추천한다. 본인 공고와 이미 지원한 공고는 제외한다.',
      ),
  });

  endpoint({
    ...detail,
    method: 'get',
    path: detail.path + '/related',
    public: true,
    summary: '동일 분야 또는 유사 기술 모집 공고 최대 3개와 추천 이유',
    result: project.array().max(3),
  });
}

/** 공고별 지원서 제출과 검토, 내 지원 현황, 지원서별 수락과 거절 경로를 등록한다. */
function registerApplications() {
  const applications = { tag: '지원', path: detail.path + '/applications', params };
  endpoint({
    ...applications,
    method: 'get',
    summary: '의뢰인의 지원서 비교',
    result: application.array(),
  });
  endpoint({
    ...applications,
    method: 'post',
    summary: '프리랜서 지원',
    success: 201,
    body: applicationSchema.meta({ id: 'CreateApplication' }),
    result: application,
  });
  endpoint({
    method: 'get',
    tag: applications.tag,
    path: '/me/applications',
    summary: '내 지원서 목록',
    result: application.array(),
  });
  endpoint({
    ...applications,
    method: 'post',
    path: '/applications/{id}/accept',
    summary: '지원자 선정 및 계약 생성',
    result: z.object({ contractId: z.string() }),
  });
  endpoint({
    ...applications,
    method: 'post',
    path: '/applications/{id}/reject',
    summary: '지원 거절',
    body: rejectionSchema,
    bodyOptional: true,
    result: application,
  });
}

/** 알림 조회와 개별 읽음, 일괄 읽음의 입력 및 응답 규격을 정의한다. */
function registerNotifications() {
  endpoint({
    method: 'get',
    tag: '알림',
    path: '/notifications',
    summary: '내 알림 최대 20건과 전체 미확인 수',
    description: '후기를 받은 역할의 공개 프로필이 닫혀 있으면 해당 계약의 상세 주소를 제공합니다.',
    query: z.object({ cursor: id.optional() }),
    result: z
      .object({
        items: notification.array(),
        unreadCount: z.int().nonnegative(),
        nextCursor: id.nullable(),
      })
      .meta({ id: 'NotificationPage' }),
  });
  endpoint({
    method: 'patch',
    tag: '알림',
    path: '/notifications/read-all',
    summary: '처음 표시한 알림까지 내 알림 전체 읽음 처리',
    body: z.strictObject({ throughId: id }),
    result: z.object({ count: z.int().nonnegative(), unreadCount: z.int().nonnegative() }),
  });
  endpoint({
    method: 'patch',
    tag: '알림',
    path: '/notifications/{id}/read',
    params,
    summary: '최초 읽음 시각 저장',
    description:
      '다시 읽어도 최초 읽음 시각은 유지합니다. 후기 알림의 이동 주소는 현재 공개 범위로 다시 확인합니다.',
    result: notification,
  });
}
