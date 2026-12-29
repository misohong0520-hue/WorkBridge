/*
 * openapi는 API 입력과 응답을 문서화한다. 화면에서 쓰는 API 타입도 이 규격에서 만든다.
 * 각 기능의 경로 설명과 Zod 스키마를 공통 규칙에 따라 OpenAPI 문서 항목으로 변환한다.
 */

import { OpenAPIRegistry, type RouteConfig } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';

export const registry = new OpenAPIRegistry();
export const timestamp = z.iso.datetime({ offset: true });
export const person = z
  .object({ id: z.string(), name: z.string(), image: z.string().nullable() })
  .meta({ id: 'Person' });
export const errorBody = z
  .object({
    code: z.string(),
    message: z.string(),
    fields: z.array(z.string()).optional(),
  })
  .meta({ id: 'ApiError' });

registry.registerComponent('securitySchemes', 'session', {
  type: 'apiKey',
  in: 'cookie',
  name: 'workbridge.session_token',
  description: 'Better Auth가 로그인 시 설정하는 로컬 세션 쿠키',
});
registry.registerComponent('securitySchemes', 'secureSession', {
  type: 'apiKey',
  in: 'cookie',
  name: '__Secure-workbridge.session_token',
  description: '운영 HTTPS에서 사용하는 Better Auth 세션 쿠키',
});

type Endpoint = {
  method: 'get' | 'post' | 'patch' | 'put' | 'delete';
  path: string;
  summary: string;
  description?: string;
  tag: string;
  params?: z.ZodObject;
  query?: z.ZodObject;
  body?: z.ZodType;
  bodyOptional?: boolean;
  result?: z.ZodType;
  success?: 200 | 201;
  public?: boolean;
  auth?: boolean;
  requestBody?: NonNullable<RouteConfig['request']>['body'];
  responses?: RouteConfig['responses'];
};

/** 주어진 데이터 구조를 JSON 요청 또는 응답의 콘텐츠 형식으로 감싼다. */
function json(schema: z.ZodType) {
  return { 'application/json': { schema } };
}

/** 인증과 업무 API의 기본 경로를 선택하고 공개 여부, 요청 본문, 성공 및 공통 오류 응답을 결합해 등록한다. */
export function endpoint(info: Endpoint) {
  // 일반 JSON은 스키마를 감싸 문서 형식을 만든다. 파일 업로드처럼 다른 형식이 필요하면 호출한 쪽이 지정한 설명을 그대로 쓴다.
  const requestBody = info.body
    ? { required: !info.bodyOptional, content: json(info.body) }
    : info.requestBody;
  const responses: RouteConfig['responses'] = {
    default: {
      description: info.auth ? 'Better Auth 인증 실패' : '입력, 인증, 권한, 상태 또는 연동 오류',
      content: json(
        info.auth ? z.object({ code: z.string().optional(), message: z.string() }) : errorBody,
      ),
    },
    ...info.responses,
  };
  if (info.result) {
    responses[info.success ?? 200] = {
      description: info.success === 201 ? '생성됨' : '성공',
      content: json(info.result),
    };
  }
  registry.registerPath({
    method: info.method,
    path: (info.auth ? '/api/auth' : '/api/v1') + info.path,
    tags: [info.tag],
    summary: info.summary,
    description: info.description,
    // 여기서는 로그인 필요 여부를 문서에 표시한다. 두 항목은 개발·운영 쿠키 중 하나를 뜻한다. 실제 접근은 라우터에서 검사한다.
    security: info.public ? [] : [{ session: [] }, { secureSession: [] }],
    request: { params: info.params, query: info.query, body: requestBody },
    responses,
  });
}
