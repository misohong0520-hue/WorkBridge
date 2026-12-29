/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 추가 08의 회원·신고 담당자를 나눠 목록 필터, 당사자 보호와 동시 처리 시 감사 기록을 확인한다.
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
  // 프로필 링크에서 쓰는 가장 긴 회원 번호도 검색과 제한·해제 요청에 그대로 전달한다.
  const target = randomUUID().padEnd(128, 'x');
  const operator = randomUUID();
  const reviewer = randomUUID();
  const peer = randomUUID();
  const temporaryReviewer = randomUUID();
  const memberAdmin = randomUUID();
  const metrics = randomUUID();
  const users = [reporter, target, operator, reviewer, peer, temporaryReviewer, memberAdmin, metrics];
  // 이름 앞부분이 같고 마지막 기호만 다른 두 사람으로 문자 그대로 검색되는지 확인한다.
  const prefix = '검사' + randomUUID().slice(0, 8);
  const names: Record<string, string> = { [reporter]: prefix + '_회원', [target]: prefix + '%회원' };
  const sessionId = randomUUID();
  let db: typeof import('../src/lib/prisma.js');

  /** 세션의 주인과 요청 경로를 정한다. 성공한 비공개 목록과 이력은 캐시 저장이 금지돼야 한다. */
  function read(actor: string, path: string) {
    return request(app)
      .get(path)
      .set('actor', actor)
      .expect('Cache-Control', /no-store/)
      .expect(200);
  }

  /** 신고자와 대상이 다른 조합으로 새 신고를 만들어 다른 검사의 처리 상태에 영향받지 않게 한다. */
  async function fileReport(actor: string, targetId: string) {
    const { body } = await request(app)
      .post('/reports')
      .set('actor', actor)
      .send({ targetId, reason: '신고 처리 테스트입니다.' })
      .expect(201);
    return body.id as string;
  }

  /** API 조건 없이 앱 DB 계정으로 이력을 읽어 행 수준 보안이 직접 차단하는 범위를 확인한다. */
  function auditCount(actorId: string, targetId: string) {
    return db.withActor(actorId, (tx) => tx.auditEntry.count({ where: { targetId } }));
  }

  // 실제 인증 대신 요청의 회원 번호를 사용하되 권한과 데이터 접근은 임시 DB에서 검사한다.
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
          data: {
            id,
            email: id + '@example.org',
            name: names[id] ?? id,
            profile: { create: { role: 'CLIENT' } },
          },
        });
      }
      // 신고와 회원 권한을 한 사람에게 섞어 주지 않는다. 통계 담당자에게는 이미 만료된 신고 권한만 준다.
      await owner.adminGrant.createMany({
        data: [
          { userId: operator, permission: 'REPORTS' },
          { userId: reviewer, permission: 'REPORTS' },
          { userId: peer, permission: 'REPORTS' },
          { userId: temporaryReviewer, permission: 'REPORTS' },
          { userId: memberAdmin, permission: 'MEMBERS' },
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
  // 이번 검사에서 만든 계정이 남긴 이력과 신고부터 지운 다음 회원과 연결을 정리한다.
  afterAll(async () => {
    try {
      if (db)
        await fixtures(async (owner) => {
          await owner.auditEntry.deleteMany({ where: { actorId: { in: users } } });
          await owner.report.deleteMany({ where: { reporterId: { in: users } } });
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
    const duplicate = await file().send(input).expect(409);
    expect(duplicate.body.code).toBe('REPORT_PENDING');
    await request(app).get('/me/reports').set('actor', target).expect(200, { items: [], total: 0 });
    await request(app).get('/admin/reports').set('actor', metrics).expect(403);
    const visible = await db.withActor(metrics, (tx) =>
      tx.report.findUnique({ where: { id: report.id } }),
    );
    expect(visible).toBeNull();
    const queue = await read(operator, '/admin/reports?status=RECEIVED');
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
    const history = await read(operator, path + '/history');
    expect(history.body).toHaveLength(3);
    await request(app)
      .get(path + '/history')
      .set('actor', reporter)
      .expect(403);
    // 종결한 뒤에는 같은 회원에게 다시 접수할 수 있다. 지난 신고와 새 신고가 상태별로 구분돼야 한다.
    const pending = await fileReport(reporter, target);
    expect(pending).not.toBe(report.id);
    const mine = await read(reporter, '/me/reports?status=CLOSED');
    expect(mine.body).toMatchObject({ total: 1, items: [{ id: report.id, status: 'CLOSED', result }] });
    expect(mine.text).not.toContain(note);
    const received = await read(reporter, '/me/reports?status=RECEIVED');
    expect(received.body).toMatchObject({ total: 1, items: [{ id: pending }] });
  });

  it('신고 권한이 있어도 신고자와 대상자는 관리 목록과 검토 이력에서 제외한다', async () => {
    const id = await fileReport(reviewer, peer);
    const path = '/admin/reports/' + id;
    const review = { status: 'REVIEWING', reason: '담당자 검토 기록' };
    await request(app).patch(path).set('actor', operator).send(review).expect(200);
    expect(await auditCount(operator, id)).toBe(1);
    for (const actor of [reviewer, peer]) {
      expect(await auditCount(actor, id)).toBe(0);
      const queue = await read(actor, '/admin/reports?status=REVIEWING');
      expect(queue.body.items).not.toContainEqual(expect.objectContaining({ id }));
      await request(app)
        .get(path + '/history')
        .set('actor', actor)
        .expect(404);
      await request(app)
        .patch(path)
        .set('actor', actor)
        .send({ ...review, status: 'ACTIONED' })
        .expect(404);
    }
    const own = await read(reviewer, '/me/reports?status=REVIEWING');
    expect(own.body).toMatchObject({ total: 1, items: [{ id, result: null }] });
    expect(own.text).not.toContain(review.reason);
    await request(app)
      .get('/admin/reports/' + randomUUID() + '/history')
      .set('actor', operator)
      .expect(404);
  });

  it('오래된 검토 화면의 결정을 거절하고 동시에 보낸 두 결정 중 하나와 그 사유만 남긴다', async () => {
    const id = await fileReport(metrics, target);
    const path = '/admin/reports/' + id;
    /** 화면이 기억한 상태와 변경할 상태를 함께 전송한다. */
    const decide = (actor: string, expectedStatus: string, status: string) =>
      request(app)
        .patch(path)
        .set('actor', actor)
        .send({ expectedStatus, status, reason: '처리 사유 ' + status });
    await decide(operator, 'UNKNOWN', 'REVIEWING').expect(400);
    await decide(operator, 'RECEIVED', 'REVIEWING').expect(200);
    // 현재 단계에서 허용되는 조치라도 이전 화면이 접수 상태라면 새로운 검토 결과를 덮어쓸 수 없다.
    await decide(reviewer, 'RECEIVED', 'ACTIONED').expect(409);
    const responses = await Promise.all([
      decide(operator, 'REVIEWING', 'ACTIONED'),
      decide(reviewer, 'REVIEWING', 'DISMISSED'),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    const winner = responses[0].status === 200 ? responses[0].body : responses[1].body;
    expect(winner.result).toBe('처리 사유 ' + winner.status);
    const history = await read(operator, path + '/history');
    expect(history.body).toHaveLength(2);
    expect(history.body).toContainEqual(
      expect.objectContaining({ action: 'REPORT:' + winner.status, reason: winner.result }),
    );
    const own = await read(metrics, '/me/reports');
    expect(own.body.items).toMatchObject([{ id, status: winner.status, result: winner.result }]);
  });

  it('신고와 회원 관리 권한을 구분하고 알 수 없는 목록 조건을 거부한다', async () => {
    await request(app).get('/admin/members').set('actor', operator).expect(403);
    await request(app).get('/admin/reports').set('actor', memberAdmin).expect(403);
    await request(app)
      .get('/admin/members/' + memberAdmin + '/history')
      .set('actor', memberAdmin)
      .expect(403);
    await request(app)
      .get('/admin/members/' + randomUUID() + '/history')
      .set('actor', memberAdmin)
      .expect(404);
    await request(app).get('/me/reports?status=UNKNOWN').set('actor', reporter).expect(400);
    await request(app).get('/me/reports?reporterId=other').set('actor', reporter).expect(400);
    await request(app).get('/admin/reports?state=ACTIVE').set('actor', operator).expect(400);
    await request(app).get('/admin/members?status=RECEIVED').set('actor', memberAdmin).expect(400);
    await request(app).get('/admin/members?state=UNKNOWN').set('actor', memberAdmin).expect(400);
  });

  it('잘못된 페이지, 길이를 넘긴 검색어와 저장할 수 없는 신고 사유를 요청 단계에서 거절한다', async () => {
    for (const page of ['0', '1.5', '1e2', '1&page=2', '100001']) {
      await request(app)
        .get('/me/reports?page=' + page)
        .set('actor', reporter)
        .expect(400);
    }
    await request(app)
      .get('/admin/members')
      .query({ search: 'x'.repeat(129) })
      .set('actor', memberAdmin)
      .expect(400);
    for (const reason of ['😀😀😀', '중간에\0잘못된 문자', '가'.repeat(1001)]) {
      await request(app)
        .post('/reports')
        .set('actor', reporter)
        .send({ targetId: peer, reason })
        .expect(400);
    }
  });

  it('회원 담당자도 본인 조치 기록은 읽거나 추가하지 못하며 이용 제한 중에는 다른 회원의 이력도 읽지 못한다', async () => {
    // 이전에 제한됐다가 해제된 담당자가 본인 이력을 조회하는 경우를 재현한다.
    await fixtures((owner) =>
      owner.auditEntry.createMany({
        data: [memberAdmin, reviewer].map((targetId) => ({
          actorId: operator,
          targetId,
          action: 'MEMBER:RESTORE',
          reason: '이전 제한 해제 기록',
        })),
      }),
    );
    expect(await auditCount(memberAdmin, memberAdmin)).toBe(0);
    expect(await auditCount(memberAdmin, reviewer)).toBe(1);
    await expect(
      db.withActor(memberAdmin, (tx) =>
        tx.auditEntry.create({
          data: {
            actorId: memberAdmin,
            targetId: memberAdmin,
            action: 'MEMBER:RESTORE',
            reason: '본인 조치 불가',
          },
        }),
      ),
    ).rejects.toThrow(/row-level security|42501/);
    await fixtures(async (owner) => {
      await owner.memberRestriction.create({ data: { userId: memberAdmin } });
      try {
        expect(await auditCount(memberAdmin, reviewer)).toBe(0);
      } finally {
        await owner.memberRestriction.delete({ where: { userId: memberAdmin } });
      }
    });
  });

  it('신고 권한을 회수하면 같은 세션의 목록과 이력 조회가 차단된다', async () => {
    // 다른 검사의 권한을 건드리지 않도록 전용 담당자의 권한만 회수한다.
    const id = await fileReport(peer, reporter);
    const path = '/admin/reports/' + id + '/history';
    await request(app)
      .patch('/admin/reports/' + id)
      .set('actor', temporaryReviewer)
      .send({ status: 'REVIEWING', reason: '권한을 회수하기 전에 직접 남긴 기록' })
      .expect(200);
    await read(temporaryReviewer, path);
    expect(await auditCount(temporaryReviewer, id)).toBe(1);
    await fixtures((owner) =>
      owner.adminGrant.update({
        where: { userId_permission: { userId: temporaryReviewer, permission: 'REPORTS' } },
        data: { revokedAt: new Date() },
      }),
    );
    await request(app).get('/admin/reports').set('actor', temporaryReviewer).expect(403);
    await request(app).get(path).set('actor', temporaryReviewer).expect(403);
    expect(await auditCount(temporaryReviewer, id)).toBe(0);
    expect(await auditCount(operator, id)).toBe(1);
  });

  it('회원 이름의 %와 _를 여러 글자나 한 글자 대신 기호 자체로 검색한다', async () => {
    const percent = await read(memberAdmin, '/admin/members').query({ search: prefix + '%' });
    const underscore = await read(memberAdmin, '/admin/members').query({ search: prefix + '_' });
    expect(percent.body).toMatchObject({ total: 1, items: [{ id: target }] });
    expect(underscore.body).toMatchObject({ total: 1, items: [{ id: reporter }] });
  });

  it('본인 제한을 막고 동시 제한과 해제를 한 번씩만 반영해 목록과 세션을 갱신한다', async () => {
    const path = '/admin/members/' + target;
    const restriction = { restricted: true, reason: '이용 제한 테스트' };
    await request(app).get('/admin/members').set('actor', metrics).expect(403);
    await request(app)
      .patch('/admin/members/' + memberAdmin + '/restriction')
      .set('actor', memberAdmin)
      .send(restriction)
      .expect(403);
    /** 이용 제한과 해제를 같은 대상에 요청해 처리 이력과 세션 변화를 대조한다. */
    const change = (restricted: boolean) =>
      request(app)
        .patch(path + '/restriction')
        .set('actor', memberAdmin)
        .send({ ...restriction, restricted });
    const restrictions = await Promise.all([change(true), change(true)]);
    expect(restrictions.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(disconnect).toHaveBeenCalledWith(sessionId);
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(await db.prisma.session.findUnique({ where: { id: sessionId } })).toBeNull();
    await request(app).get('/me').set('actor', target).expect(403);
    const listing = await read(memberAdmin, '/admin/members').query({ search: target });
    expect(listing.body.total).toBe(1);
    expect(listing.body.items[0].restriction).not.toBeNull();
    expect(listing.body.items[0]).not.toHaveProperty('email');
    // 두 회원의 이름은 같은 검색어로 시작하고 제한 여부만 다르다. 상태와 이름 모두 총건수에도 적용되어야 한다.
    const restricted = await read(memberAdmin, '/admin/members').query({
      search: prefix,
      state: 'RESTRICTED',
    });
    const active = await read(memberAdmin, '/admin/members').query({ search: prefix, state: 'ACTIVE' });
    expect(restricted.body).toMatchObject({ total: 1, items: [{ id: target }] });
    expect(active.body).toMatchObject({ total: 1, items: [{ id: reporter, restriction: null }] });
    const restores = await Promise.all([change(false), change(false)]);
    expect(restores.map((response) => response.status).sort()).toEqual([200, 409]);
    await request(app).get('/me').set('actor', target).expect(200);
    const history = await read(memberAdmin, path + '/history');
    expect(history.body).toHaveLength(2);
    expect(history.body.map((entry: { action: string }) => entry.action).sort()).toEqual([
      'MEMBER:RESTORE',
      'MEMBER:RESTRICT',
    ]);
    await request(app)
      .get(path + '/history')
      .set('actor', target)
      .expect(403);
  });
});
