/*
 * openapi는 API 입력과 응답을 문서화한다. 화면에서 쓰는 API 타입도 이 규격에서 만든다.
 * 인증과 본인 전용 정보, 역할별 프로필의 공개 범위, 사진·작업물 등록 조건을 구분한다.
 */

import { z } from 'zod';

import {
  freelancerQuerySchema,
  onboardingSchema,
  portfolioSchema,
  portfolioVisibilitySchema,
  profileIdSchema,
  profileSchema,
} from '../modules/profile/profile.schema.js';
import { endpoint, errorBody, person, timestamp } from './registry.js';

const storageUnavailable = {
  description: '저장소 접근 실패 또는 일시적 장애 (STORAGE_UNAVAILABLE)',
  content: { 'application/json': { schema: errorBody } },
};
// 첫 활동을 등록한 회원이면 어느 쪽으로 시작했든 본인 사진이나 작업물을 올릴 수 있다.
const uploadErrors = {
  400: {
    description: '입력, 파일 형식 또는 용량 오류. 이미지 본문을 읽지 못한 경우 BAD_FILE을 반환합니다.',
    content: { 'application/json': { schema: errorBody } },
  },
  403: {
    description: '기본 프로필 미등록 또는 회원 이용 제한',
    content: { 'application/json': { schema: errorBody } },
  },
  503: storageUnavailable,
};

const authUser = z
  .object({
    ...person.shape,
    email: z.email(),
    emailVerified: z.boolean(),
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  .meta({ id: 'AuthUser' });

/** 이메일 가입과 로그인, Google 인증 시작과 복귀, 세션 확인 및 로그아웃에 쓰는 Better Auth 요청을 등록한다. */
export function registerAuth() {
  const auth = { tag: 'Better Auth', auth: true, public: true, method: 'post' } as const;
  const credentials = z.object({ email: z.email(), password: z.string().min(8).max(128) });
  const result = z.object({ user: authUser, token: z.string().nullable() });
  endpoint({
    ...auth,
    path: '/sign-up/email',
    summary: '이메일 회원가입',
    result,
    body: credentials.extend({ name: z.string().min(1) }),
  });
  endpoint({
    ...auth,
    path: '/sign-in/email',
    summary: '이메일 로그인',
    body: credentials,
    result: result.extend({ redirect: z.boolean(), url: z.string().optional() }),
  });
  endpoint({
    ...auth,
    path: '/sign-in/social',
    summary: 'Google 로그인 시작',
    // 로그인에 실패하거나 동의를 취소하면 시작한 가입·로그인 화면으로 돌아갈 수 있다.
    body: z.object({
      provider: z.literal('google'),
      callbackURL: z.string(),
      errorCallbackURL: z.string().optional(),
    }),
    result: z.object({ redirect: z.boolean(), url: z.string() }),
  });
  endpoint({
    ...auth,
    method: 'get',
    path: '/callback/google',
    summary: 'Google 로그인 콜백',
    query: z.object({ code: z.string().optional(), state: z.string(), error: z.string().optional() }),
    responses: { 302: { description: '요청 검증 후 로그인 결과에 따라 이동' } },
  });
  endpoint({
    ...auth,
    method: 'get',
    path: '/get-session',
    summary: '현재 로그인 세션',
    result: z
      .object({
        user: authUser,
        session: z.object({
          id: z.string(),
          userId: z.string(),
          token: z.string(),
          expiresAt: timestamp,
          createdAt: timestamp,
          updatedAt: timestamp,
        }),
      })
      .nullable(),
  });
  endpoint({
    ...auth,
    public: false,
    path: '/sign-out',
    summary: '로그아웃',
    result: z.object({ success: z.boolean() }),
  });
}

const portfolio = z
  .object({
    id: z.string(),
    title: z.string(),
    url: z.string().nullable(),
    contentType: z.string().nullable(),
    isPublic: z.boolean(),
  })
  .meta({ id: 'PortfolioItem' });
const profile = z
  .object({
    userId: z.string(),
    role: onboardingSchema.shape.role,
    bio: z.string(),
    career: z.string(),
    skills: z.array(z.string()),
    companyName: z.string().nullable(),
    industry: z.string().nullable(),
    website: z.string().nullable(),
    category: z.string().nullable(),
    yearsExperience: z.int().nullable(),
    hourlyRate: z.int().nullable(),
  })
  .meta({ id: 'Profile' });
const reputation = {
  averageRating: z.number().nullable(),
  reviewCount: z.int(),
  reviewsReceived: z.array(
    z.object({
      id: z.string(),
      rating: z.int(),
      comment: z.string(),
      createdAt: timestamp,
      tags: z.array(z.string()),
    }),
  ),
};
const details = z.object({ ...profile.shape, portfolio: portfolio.array() });
const tag = '프로필';
const params = z.object({ id: profileIdSchema });

/** 내 정보와 이미지, 공개 프로필, 작업물의 규격을 한 번에 등록하는 진입점이다. */
export function registerProfile() {
  registerMyProfile();
  registerAvatars();
  registerPublicProfiles();
  registerPortfolio();
}

/** 로그인한 회원이 자신의 정보를 조회하고 활동에 필요한 프로필 필드를 저장하는 규격을 정의한다. */
function registerMyProfile() {
  endpoint({
    method: 'get',
    tag,
    path: '/me',
    summary: '내 프로필',
    result: z
      .object({
        ...person.shape,
        email: z.email(),
        profile: details.nullable(),
        missingFields: z.array(z.string()),
        missingClientFields: z.string().array(),
        missingFreelancerFields: z.string().array(),
        permissions: z.array(z.enum(['METRICS', 'SETTLEMENTS', 'REFUNDS', 'MEMBERS', 'REPORTS'])),
      })
      .meta({ id: 'Me' }),
  });
  endpoint({
    method: 'post',
    tag,
    path: '/me/profile',
    summary: '첫 활동 선택 및 프로필 등록',
    body: onboardingSchema,
    success: 201,
    result: profile,
  });
  endpoint({
    method: 'patch',
    tag,
    path: '/me/profile',
    summary: '내 프로필 수정',
    body: profileSchema,
    result: profile,
  });
}

/** 회원 이미지의 파일 업로드 형식과 ID로 이미지를 읽을 때의 응답을 구분한다. */
function registerAvatars() {
  endpoint({
    method: 'post',
    tag,
    path: '/me/avatar',
    summary: '공개 프로필 사진 등록·교체',
    description: '기본 프로필을 등록한 본인만 5 MiB 이하의 PNG·JPEG·WebP 사진 한 장을 올릴 수 있습니다.',
    requestBody: {
      required: true,
      content: {
        'multipart/form-data': {
          schema: {
            type: 'object',
            required: ['file'],
            properties: { file: { type: 'string', format: 'binary' } },
          },
        },
      },
    },
    result: z.object({ image: z.string() }),
    responses: uploadErrors,
  });
  endpoint({
    method: 'get',
    tag,
    path: '/avatars/{id}',
    params,
    public: true,
    summary: '공개 프로필 사진',
    responses: {
      200: { description: '등록한 사진' },
      302: { description: '단기 S3 주소로 이동' },
      503: storageUnavailable,
    },
  });
}

/** 의뢰인 상세와 프리랜서 검색·상세에서 노출할 필드와 조회 조건을 명시한다. */
function registerPublicProfiles() {
  endpoint({
    method: 'get',
    tag,
    path: '/clients/{id}',
    params,
    summary: '의뢰인 공개 프로필과 받은 후기',
    description: '의뢰인으로 시작했거나 회사명과 사업 분야를 모두 등록한 회원을 조회합니다.',
    public: true,
    result: z
      .object({
        ...person.shape,
        ...reputation,
        profile: profile.pick({ bio: true, companyName: true, industry: true, website: true }),
      })
      .meta({ id: 'ClientProfile' }),
  });
  endpoint({
    method: 'get',
    tag,
    path: '/freelancers',
    summary: '프리랜서 검색',
    public: true,
    query: freelancerQuerySchema,
    result: z
      .object({
        items: z.array(
          z.object({
            ...person.shape,
            bio: z.string(),
            skills: z.array(z.string()),
            portfolioCount: z.int(),
            reviewCount: z.int(),
            averageRating: z.number().nullable(),
          }),
        ),
        total: z.int(),
      })
      .meta({ id: 'FreelancerPage' }),
  });
  endpoint({
    method: 'get',
    tag,
    path: '/freelancers/{id}',
    params,
    summary: '프리랜서 공개 프로필과 받은 후기',
    description: '프리랜서로 시작했거나 활동 분야와 기술을 모두 등록한 회원을 조회합니다.',
    public: true,
    result: z
      .object({
        ...person.shape,
        profile: details.omit({ companyName: true, industry: true, website: true }),
        ...reputation,
      })
      .meta({ id: 'Freelancer' }),
  });
}

/** 링크 또는 파일 등록과 공개 범위 변경, 첨부 파일 열람에 필요한 입력을 정의한다. */
function registerPortfolio() {
  const fields = {
    title: { type: 'string', minLength: 1, maxLength: 120 },
    isPublic: { type: 'boolean' },
  } as const;
  endpoint({
    method: 'post',
    tag,
    path: '/me/portfolio',
    summary: '기본 프로필을 등록한 회원의 포트폴리오 등록',
    requestBody: {
      required: true,
      description: 'HTTPS 링크 또는 1바이트~5 MiB의 PNG·JPEG·WebP·PDF 한 개. 기본 비공개',
      content: {
        'application/json': {
          schema: z.strictObject({
            title: portfolioSchema.shape.title,
            url: portfolioSchema.shape.url.unwrap(),
            isPublic: z.boolean().optional(),
          }),
        },
        'multipart/form-data': {
          schema: {
            // 파일과 주소 중 하나만 필요하다. 화면의 타입에도 각 방식의 필수 항목을 따로 표시한다.
            oneOf: [
              {
                type: 'object',
                additionalProperties: false,
                required: ['title', 'file'],
                properties: { ...fields, file: { type: 'string', format: 'binary' } },
              },
              {
                type: 'object',
                additionalProperties: false,
                required: ['title', 'url'],
                properties: {
                  ...fields,
                  url: { type: 'string', format: 'uri', pattern: '^https://', maxLength: 2000 },
                },
              },
            ],
          },
        },
      },
    },
    result: portfolio,
    success: 201,
    responses: uploadErrors,
  });
  endpoint({
    method: 'patch',
    tag,
    path: '/me/portfolio/{id}',
    params,
    summary: '공개 범위 변경',
    body: portfolioVisibilitySchema,
    result: portfolio,
  });
  endpoint({
    method: 'get',
    tag,
    path: '/portfolio/{id}/file',
    params,
    summary: '공개 항목 또는 본인의 첨부 파일',
    public: true,
    responses: {
      200: {
        description: '개발용 파일 다운로드',
        content: {
          'application/octet-stream': { schema: { type: 'string', format: 'binary' } },
        },
      },
      302: { description: '접근 권한 확인 후 90초간 유효한 S3 다운로드 주소로 이동' },
      503: storageUnavailable,
    },
  });
}
