/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 신고를 등록한 회원과 처리 담당자를 나눠 처리 이력, 회원 제한과 관리자 권한 회수를 검사한다.
 */

import { randomUUID } from 'node:crypto';

import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { fixtures } from './test-owner.js';
import { tradeDatabaseUrl } from './trade-database.js';

vi.mock('../src/lib/auth.js', () => ({
  auth: {
    api: {
      /** 검사 요청의 헤더로 행위자를 설정해 회원별 권한을 독립적으로 확인한다. */
      getSession: async ({ headers }: { headers: Headers }) => {
        const id = headers.get('actor');
        return { response: id ? { user: { id } } : null, headers: new Headers() };
      },
    },
  },
}));
// 계정 이용 제한 시 기존 연결을 끊으라는 요청이 전달되는지 기록한다.
const disconnect = vi.hoisted(() => vi.fn());
vi.mock('../src/realtime/socket.js', () => ({ disconnectSession: disconnect }));

describe.runIf(process.env.WORKBRIDGE_INTEGRATION === '1')('회원 신고, 처리 이력과 권한 회수', () => {
  const app = express();
  const reporter = randomUUID();
  const target = randomUUID();
  const operator = randomUUID();
  const metrics = randomUUID();
  const users = [reporter, target, operator, metrics];
  const sessionId = randomUUID();
  let db: typeof import('../src/lib/prisma.js');
  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', tradeDatabaseUrl('app'));
    vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:4000');
    vi.stubEnv('FRONTEND_ORIGIN', 'http://localhost:3000');
    vi.stubEnv('BETTER_AUTH_SECRET', randomUUID() + randomUUID());
    db = await import('../src/lib/prisma.js');
    const { profileRouter } = await import('../src/modules/profile/profile.route.js');
    const { errorHandler } = await import('../src/middleware/error.middleware.js');
    app.use(express.json(), profileRouter, errorHandler);
    await fixtures(async (owner) => {
      for (const id of users) {
        await owner.user.create({
          data: { id, email: id + '@example.org', name: id, profile: { create: { role: 'CLIENT' } } },
        });
      }
      // 신고 담당자와 통계 담당자를 구분한다. 통계 담당자에게도 이미 만료된 신고 권한을 줘 유효 기간을 검사한다.
      await owner.adminGrant.createMany({
        data: [
          { userId: operator, permission: 'REPORTS' },
          { userId: operator, permission: 'MEMBERS' },
          { userId: metrics, permission: 'METRICS' },
          { userId: metrics, permission: 'REPORTS', expiresAt: new Date(0) },
        ],
      });
      // 이용 제한 전에 로그인했던 기기를 재현한다. 제한한 뒤에는 이 세션도 사용할 수 없어야 한다.
      await owner.session.create({
        data: {
          id: sessionId,
          userId: target,
          token: randomUUID(),
          expiresAt: new Date(Date.now() + 600000),
        },
      });
    });
  }, 30000);
  afterAll(async () => {
    try {
      if (db)
        await fixtures(async (owner) => {
          await owner.auditEntry.deleteMany({ where: { actorId: operator } });
          await owner.report.deleteMany({ where: { reporterId: reporter, targetId: target } });
          await owner.user.deleteMany({ where: { id: { in: users } } });
        });
    } finally {
      await db?.prisma.$disconnect();
      vi.unstubAllEnvs();
    }
  });

  it('신고자는 진행 상태와 공개 결과만 확인하며 담당자는 정해진 순서로 처리한다', async () => {
    const reason = '신고 처리 테스트입니다.';
    const input = { targetId: target, reason };
    /** 같은 신고자의 새 요청을 준비해 입력이나 신고 대상을 바꾼 결과를 비교한다. */
    const file = () => request(app).post('/reports').set('actor', reporter);
    await request(app).post('/reports').send(input).expect(401);
    await file()
      .send({ ...input, targetId: reporter })
      .expect(400);
    await file()
      .send({ ...input, status: 'CLOSED' })
      .expect(400);
    const { body: report } = await file().send(input).expect(201);
    expect(report).toMatchObject({ status: 'RECEIVED', target: { id: target }, result: null });
    await file().send(input).expect(409);
    await request(app).get('/me/reports').set('actor', target).expect(200, { items: [], total: 0 });
    await request(app).get('/admin/reports').set('actor', metrics).expect(403);
    const visible = await db.withActor(metrics, (tx) =>
      tx.report.findUnique({ where: { id: report.id } }),
    );
    expect(visible).toBeNull();
    const queue = await request(app)
      .get('/admin/reports?status=RECEIVED')
      .set('actor', operator)
      .expect(200);
    expect(queue.body.items).toContainEqual(report);
    expect(report).not.toHaveProperty('reporterId');
    const path = '/admin/reports/' + report.id;
    /** 처리 상태와 기록할 사유를 바꿔 가며 신고의 허용된 상태 전환을 확인한다. */
    const change = (status: string, note: string) =>
      request(app).patch(path).set('actor', operator).send({ status, reason: note });
    const note = '비공개 검토 기록';
    const result = '회원 안내를 완료했습니다.';
    await change('CLOSED', note).expect(409);
    await change('REVIEWING', note).expect(200);
    await change('ACTIONED', result).expect(200);
    await change('CLOSED', note).expect(200);
    await change('DISMISSED', note).expect(409);
    const history = await request(app)
      .get(path + '/history')
      .set('actor', operator)
      .expect(200);
    expect(history.body).toHaveLength(3);
    await request(app)
      .get(path + '/history')
      .set('actor', reporter)
      .expect(403);
    const mine = await request(app).get('/me/reports').set('actor', reporter).expect(200);
    expect(mine.body.items).toMatchObject([{ status: 'CLOSED', result }]);
    expect(mine.text).not.toContain(note);
    await fixtures((owner) =>
      owner.adminGrant.update({
        where: { userId_permission: { userId: operator, permission: 'REPORTS' } },
        data: { revokedAt: new Date() },
      }),
    );
    await request(app).get('/admin/reports').set('actor', operator).expect(403);
  });

  it('본인 제한을 막고 회원 이용 제한 시 기존 세션과 소켓도 종료한다', async () => {
    const path = '/admin/members/' + target;
    const restriction = { restricted: true, reason: '이용 제한 테스트' };
    await request(app).get('/admin/members').set('actor', metrics).expect(403);
    await request(app)
      .patch('/admin/members/' + operator + '/restriction')
      .set('actor', operator)
      .send(restriction)
      .expect(403);
    /** 이용 제한과 해제를 같은 대상에 요청해 처리 이력과 세션 변화를 대조한다. */
    const change = (restricted: boolean) =>
      request(app)
        .patch(path + '/restriction')
        .set('actor', operator)
        .send({ ...restriction, restricted });
    await change(true).expect(200);
    expect(disconnect).toHaveBeenCalledWith(sessionId);
    expect(await db.prisma.session.findUnique({ where: { id: sessionId } })).toBeNull();
    await request(app).get('/me').set('actor', target).expect(403);
    const listing = await request(app)
      .get('/admin/members')
      .query({ search: target })
      .set('actor', operator)
      .expect(200);
    expect(listing.body.total).toBe(1);
    expect(listing.body.items[0].restriction).not.toBeNull();
    expect(listing.body.items[0]).not.toHaveProperty('email');
    await change(false).expect(200);
    await request(app).get('/me').set('actor', target).expect(200);
    const history = await request(app)
      .get(path + '/history')
      .set('actor', operator)
      .expect(200);
    expect(history.body).toHaveLength(2);
    await request(app)
      .get(path + '/history')
      .set('actor', target)
      .expect(403);
  });
});
