/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 이 파일은 인증과 DB를 대체한 Express 앱에서 상태 조회, 출처 확인, 본문 검사와 경로 오류의 응답을 확인한다.
 */

import request from 'supertest';
import { afterEach, expect, it, vi } from 'vitest';

import { app } from '../src/app.js';
import { healthSchema } from '../src/config/features.js';
import { openapiDocument } from '../src/openapi/index.js';

// 실제 설정 파일이나 로그인 계정, DB를 쓰지 않고 기본적으로 비회원 요청을 보낸다.
const query = vi.hoisted(() => vi.fn());
vi.mock('../src/config/env.js', () => ({
  env: { NODE_ENV: 'test', FRONTEND_ORIGIN: 'http://localhost:3000', ALLOW_MOCK_PAYMENTS: false },
}));
vi.mock('../src/lib/prisma.js', () => ({ prisma: { $queryRaw: query }, withActor: vi.fn() }));
vi.mock('../src/lib/auth.js', () => ({
  googleEnabled: false,
  auth: {
    handler: vi.fn(),
    api: { getSession: async () => ({ response: null, headers: new Headers() }) },
  },
}));

// 한 검사에서 가로챈 오류 기록과 쿼리 응답이 다음 검사에 남지 않게 한다.
afterEach(() => {
  vi.restoreAllMocks();
  query.mockReset();
});

it('DB 확인에 실패하면 명세에 맞춰 503을 보내고 복구 후 같은 주소에서 정상 상태를 돌려준다', async () => {
  const path = '/api/v1/health';
  query.mockRejectedValueOnce(new Error('private-database-detail')).mockResolvedValueOnce([1]);
  const failure = await request(app).get(path).expect(503).expect('Cache-Control', 'no-store');
  // 상태 점검 도구도 서비스 중단과 예기치 않은 오류를 구분할 수 있도록 명세에 별도 응답이 있는지 본다.
  expect(openapiDocument.paths?.[path]?.get?.responses?.[failure.status]).toMatchObject({
    content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
  });
  expect(failure.body).toEqual({ code: 'DATABASE_UNAVAILABLE', message: expect.any(String) });
  expect(failure.text).not.toContain('private-database-detail');
  const success = await request(app).get(path).expect(200).expect('Cache-Control', 'no-store');
  expect(healthSchema.parse(success.body)).toEqual(success.body);
  expect(query).toHaveBeenCalledTimes(2);
});

const projects = '/api/v1/projects';
it('허용하지 않은 출처의 변경 요청은 JSON 본문을 읽기 전에 거절한다', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const wrongOrigin = await request(app)
    .post(projects)
    .set('Origin', 'https://other.invalid')
    .type('json')
    .send('{')
    .expect(403);
  expect(wrongOrigin.body.code).toBe('ORIGIN');
  await request(app).post(projects).set('Cookie', 'test=1').send({}).expect(403);
  // 주소가 같아도 브라우저가 다른 사이트에서 보낸 요청으로 표시했다면 거절한다.
  await request(app)
    .post(projects)
    .set('Origin', 'http://localhost:3000')
    .set('Sec-Fetch-Site', 'cross-site')
    .send({})
    .expect(403);
  await request(app).post(projects).set('Origin', 'http://localhost:3000').send({}).expect(401);
  expect(log).not.toHaveBeenCalled();
});

it.each([
  ['Content-Type', 'application/json; charset=iso-8859-1'],
  ['Content-Encoding', 'compress'],
])('지원하지 않는 JSON %s 값은 서버 오류로 기록하지 않고 415로 답한다', async (header, value) => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const response = await request(app)
    .post(projects)
    .type('json')
    .set(header, value)
    .send('{}')
    .expect(415);
  expect(response.body.code).toBe('BAD_BODY');
  expect(response.text).not.toContain(value);
  expect(log).not.toHaveBeenCalled();
});

it('잘못된 JSON과 없는 경로의 오류를 구분한다', async () => {
  const malformed = await request(app).post(projects).type('json').send('{').expect(400);
  expect(malformed.body.code).toBe('BAD_BODY');
  const missing = await request(app).get('/api/v1/missing-route').expect(404);
  expect(missing.body.code).toBe('NOT_FOUND');
});

it('1 MiB JSON은 인증 단계까지 넘기고 한 바이트 더 크면 413으로 거절한다', async () => {
  // 닫는 괄호 뒤의 공백은 유효한 JSON이므로 크기만 달리해 비교할 수 있다.
  const limit = '{}'.padEnd(1024 * 1024);
  await request(app).post(projects).type('json').send(limit).expect(401);
  const large = await request(app)
    .post(projects)
    .type('json')
    .send(limit + ' ')
    .expect(413);
  expect(large.body.code).toBe('BAD_BODY');
});
