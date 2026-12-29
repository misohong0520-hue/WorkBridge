/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 마켓 API와 PostgreSQL의 접근 정책을 함께 검사한다. 동시 선정, 자동 마감, 소켓 알림과 일괄 읽음 범위를 확인한다.
 */

import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { io } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { prepareProfile } from './complete-profile.js';
import { fixtures, localIntegrationUrl } from './test-owner.js';
type Agent = ReturnType<typeof request.agent>;
type Account = { id: string; browser: Agent; credentials: { email: string; password: string } };
const runId = randomUUID();
const accounts: Account[] = [];
const draft = {
  title: '마켓 테스트 ' + runId,
  description: '단순한 상품 검색 기능',
  category: '웹',
  duration: 30,
  deadline: new Date(Date.now() + 86_400_000).toISOString(),
  budget: 150000,
  skills: ['React'],
};
const application = { amount: 130000, duration: 15, message: '검색 기능에 지원합니다.' };

describe.runIf(process.env.WORKBRIDGE_INTEGRATION === '1')('마켓 API와 PostgreSQL 권한', () => {
  let app: typeof import('../src/app.js').app;
  let db: typeof import('../src/lib/prisma.js');
  let owner: Account;
  let outsider: Account;
  let first: Account;
  let second: Account;

  /** 가입 후 쿠키를 유지하는 요청 도구와 회원 ID를 저장해 여러 계정을 동시에 검증한다. */
  async function register(role: 'CLIENT' | 'FREELANCER'): Promise<Account> {
    const browser = request.agent(app).set('Origin', 'http://localhost:3000');
    const credentials = { email: randomUUID() + '@example.com', password: randomUUID(), name: role };
    const signup = await browser.post('/api/auth/sign-up/email').send(credentials).expect(200);
    const account = { id: signup.body.user.id as string, browser, credentials };
    accounts.push(account);
    const profile = await prepareProfile(browser, role);
    expect(profile.status).toBeGreaterThanOrEqual(200);
    expect(profile.status).toBeLessThan(300);
    return account;
  }

  /** 공고를 생성하고 게시한 뒤 다른 요청에서 재사용할 상세 경로와 ID를 반환한다. */
  async function openProject() {
    const created = await owner.browser.post('/api/v1/projects').send(draft).expect(201);
    const path = '/api/v1/projects/' + created.body.id;
    await request(app).get(path).expect(404);
    await outsider.browser.patch(path).send({ title: '다른 의뢰인' }).expect(404);
    await owner.browser.post(path + '/publish').expect(200);
    return { path, id: created.body.id as string };
  }

  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', localIntegrationUrl());
    vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:4000');
    vi.stubEnv('FRONTEND_ORIGIN', 'http://localhost:3000');
    vi.stubEnv('BETTER_AUTH_SECRET', randomUUID() + randomUUID());
    ({ app } = await import('../src/app.js'));
    db = await import('../src/lib/prisma.js');
    owner = await register('CLIENT');
    outsider = await register('CLIENT');
    first = await register('FREELANCER');
    second = await register('FREELANCER');
  }, 30_000);

  afterAll(async () => {
    try {
      // 이번 검사에서 만든 회원의 ID만 모아 본인 소유 자료로 정리 대상을 한정한다.
      const ids = accounts.map(({ id }) => id);
      if (!ids.length) return;
      await fixtures((db) =>
        db.$transaction(async (tx) => {
          const project = { ownerId: { in: ids } };
          await tx.contract.deleteMany({ where: { project } });
          await tx.application.deleteMany({ where: { project } });
          await tx.project.deleteMany({ where: project });
          await tx.user.deleteMany({ where: { id: { in: ids } } });
        }),
      );
    } finally {
      await db?.prisma.$disconnect();
      vi.unstubAllEnvs();
    }
  });

  it('검색과 추천, 반복 북마크 처리, 계정별 DB 접근 범위를 검증한다', async () => {
    const { id, path } = await openProject();
    const search = await request(app)
      .get('/api/v1/projects')
      .query({ search: runId, skill: 'react' })
      .expect(200);
    expect(search.body.items).toContainEqual(expect.objectContaining({ id, isBookmarked: false }));
    const skills = await request(app)
      .get('/api/v1/projects')
      .query({ search: 'eaCT', category: '웹' })
      .expect(200);
    expect(skills.body.items).toContainEqual(expect.objectContaining({ id }));
    const missing = await request(app).get('/api/v1/projects').query({ skill: runId }).expect(200);
    expect(missing.body.total).toBe(0);
    const recommended = await first.browser.get('/api/v1/me/recommendations').expect(200);
    expect(recommended.body).toContainEqual(expect.objectContaining({ id }));
    for (let attempt = 0; attempt < 2; attempt++) {
      await first.browser.put('/api/v1/bookmarks/' + id).expect(200, { isBookmarked: true });
    }
    const bookmarks = await first.browser.get('/api/v1/me/bookmarks').expect(200);
    expect(bookmarks.body).toEqual([expect.objectContaining({ id, isBookmarked: true })]);
    await second.browser.get('/api/v1/me/bookmarks').expect(200, []);
    const where = { projectId: id };
    expect(await db.withActor(first.id, (tx) => tx.bookmark.count({ where }))).toBe(1);
    expect(await db.withActor(second.id, (tx) => tx.bookmark.count({ where }))).toBe(0);
    expect(await db.prisma.bookmark.count({ where })).toBe(0);
    await first.browser.delete('/api/v1/bookmarks/' + id).expect(200, { isBookmarked: false });
    await owner.browser.delete(path).expect(200, { id });
  });

  it('두 명을 동시에 선정할 때 한 명만 수락하고 나머지를 거절하며 알림을 격리한다', async () => {
    const { id, path } = await openProject();
    /** 같은 공고에 서로 다른 회원으로 지원해 한 명만 선정되는지 확인할 조건을 만든다. */
    const apply = (account: Account) => account.browser.post(path + '/applications').send(application);
    const a = await apply(first).expect(201);
    await apply(first).expect(409);
    const b = await apply(second).expect(201);
    await outsider.browser.get(path + '/applications').expect(403);
    await owner.browser.delete(path).expect(409);
    // 의뢰인이 두 지원자를 거의 동시에 수락한 상황이다. 누가 선정되든 계약은 하나이고 나머지 요청은 409여야 한다.
    const decisions = await Promise.all(
      [a, b].map(({ body }) => owner.browser.post('/api/v1/applications/' + body.id + '/accept')),
    );
    expect(decisions.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await db.withActor(owner.id, (tx) => tx.contract.count({ where: { projectId: id } }))).toBe(
      1,
    );
    const applicants = await owner.browser.get(path + '/applications').expect(200);
    expect(applicants.body.map((row: { status: string }) => row.status).sort()).toEqual([
      'ACCEPTED',
      'REJECTED',
    ]);
    const publicProject = await request(app).get(path).expect(200);
    expect(publicProject.body.contractId).toBeNull();

    const inbox = await first.browser.get('/api/v1/notifications').expect(200);
    const notificationId = inbox.body.items[0].id as string;
    const read = '/api/v1/notifications/' + notificationId + '/read';
    await second.browser.patch(read).expect(404);
    const where = { id: notificationId };
    // HTTP에서 남의 알림을 숨긴 뒤 DB에서도 같은 요청자가 읽음 시각을 바꿀 수 없는지 따로 검사한다.
    const denied = await db.withActor(second.id, (tx) =>
      tx.notification.updateMany({ where, data: { readAt: new Date() } }),
    );
    expect(denied.count).toBe(0);
    expect(await db.prisma.notification.count({ where })).toBe(0);
    const original = await first.browser.patch(read).expect(200);
    const repeated = await first.browser.patch(read).expect(200);
    expect(repeated.body.readAt).toBe(original.body.readAt);
    expect(original.body.readAt).toBeTruthy();
  }, 15_000);

  it('마감 후 지원을 거부하고 만료 작업이 기존 대기자를 한 번만 처리한다', async () => {
    const { closeProject } = await import('../src/modules/projects/project.close.js');
    const { id, path } = await openProject();
    const applied = await first.browser
      .post(path + '/applications')
      .send(application)
      .expect(201);
    await fixtures((db) =>
      db.project.update({ where: { id }, data: { deadline: new Date(Date.now() - 1000) } }),
    );
    await second.browser
      .post(path + '/applications')
      .send(application)
      .expect(409);
    await owner.browser.post('/api/v1/applications/' + applied.body.id + '/accept').expect(409);
    expect(await closeProject(owner.id, id, true)).toMatchObject({ status: 'CLOSED' });
    expect(await closeProject(owner.id, id, true)).toBeNull();
    const applicants = await owner.browser.get(path + '/applications').expect(200);
    expect(applicants.body).toEqual([expect.objectContaining({ status: 'REJECTED' })]);
  });

  it('같은 시각에 생성된 알림들을 빠짐없이 복구하고 타인의 커서를 거절한다', async () => {
    const { notify } = await import('../src/modules/notifications/notification.service.js');
    // 같은 시각의 알림을 한 페이지보다 많이 생성해 다음 페이지에 누락이 없는지 확인한다.
    const batch = Array.from({ length: 24 }, (_, index) => ({
      recipientId: outsider.id,
      eventKey: runId + '-' + index,
      title: '재연결 복구',
      type: 'APPLICATION_SUBMITTED',
      message: String(index),
      link: '/me/projects',
    }));
    await db.withActor(owner.id, (tx) => notify(tx, batch));
    const url = '/api/v1/notifications';
    const page = await outsider.browser.get(url).expect(200);
    expect(page.body.unreadCount).toBe(24);
    const cursor = page.body.nextCursor;
    expect(cursor).toBeTruthy();
    await owner.browser.get(url).query({ cursor }).expect(400);
    const next = await outsider.browser.get(url).query({ cursor }).expect(200);
    expect(next.body.nextCursor).toBeNull();
    const all = [...page.body.items, ...next.body.items];
    expect(new Set(all.map(({ id }) => id)).size).toBe(24);
  });

  it('같은 회원의 알림 두 건이 동시에 저장돼도 목록을 연 후 확정된 알림은 읽지 않는다', async () => {
    const { notify } = await import('../src/modules/notifications/notification.service.js');
    const recipient = await register('CLIENT');
    const url = '/api/v1/notifications';
    const notice = {
      recipientId: recipient.id,
      type: 'APPLICATION_SUBMITTED',
      title: '새 지원',
      message: '지원서가 도착했습니다.',
      link: '/me/projects',
    };
    let secondWrite: Promise<unknown> | undefined;
    let throughId: string;
    try {
      throughId = await db.withActor(first.id, async (tx) => {
        // 이 업무가 시작된 후 다른 연결이 먼저 알림을 확정한다. 업무 시작 시각을 쓰면 첫 번째 지원이 이보다 과거가 된다.
        await db.withActor(owner.id, (other) => notify(other, [{ ...notice, eventKey: 'visible' }]));
        // 첫 업무의 알림은 아직 확정하지 않는다. 같은 수신자의 다음 알림이 이를 앞지르면 안 된다.
        await notify(tx, [{ ...notice, eventKey: 'waiting', title: '첫 번째 지원' }]);
        secondWrite = db.withActor(second.id, (other) =>
          notify(other, [{ ...notice, eventKey: 'next', title: '두 번째 지원' }]),
        );
        // 임의로 시간을 재지 않고 이 연결 때문에 실제로 다른 쓰기가 대기할 때 목록을 연다.
        await vi.waitFor(async () => {
          const [row] = await tx.$queryRaw<{ waiting: boolean }[]>`
            SELECT EXISTS (SELECT FROM pg_locks WHERE NOT granted
              AND pg_backend_pid() = ANY(pg_blocking_pids(pid))) AS waiting`;
          expect(row.waiting).toBe(true);
        });
        const page = await recipient.browser.get(url).expect(200);
        expect(page.body.unreadCount).toBe(1);
        return page.body.items[0].id as string;
      });
    } finally {
      await secondWrite;
    }
    const read = await recipient.browser
      .patch(url + '/read-all')
      .send({ throughId })
      .expect(200);
    expect(read.body).toEqual({ count: 1, unreadCount: 2 });
    const latest = await recipient.browser.get(url).expect(200);
    expect(latest.body.items).toMatchObject([
      { title: '두 번째 지원', readAt: null },
      { title: '첫 번째 지원', readAt: null },
      { id: throughId, readAt: expect.any(String) },
    ]);
    // 서로 다른 저장 묶음의 순서가 같은 밀리초에 만들어진 임의 ID에 좌우되지 않는지 확인한다.
    const [newest, previous, visible] = latest.body.items;
    expect(Date.parse(newest.createdAt)).toBeGreaterThan(Date.parse(previous.createdAt));
    expect(Date.parse(previous.createdAt)).toBeGreaterThan(Date.parse(visible.createdAt));
  });

  it('실제 로그인 세션으로 지원 알림을 수신하고 로그아웃 즉시 구독을 종료한다', async () => {
    const { initSocket } = await import('../src/realtime/socket.js');
    const { path } = await openProject();
    const origin = 'http://localhost:3000';
    const browser = request.agent(app).set('Origin', origin);
    const login = await browser.post('/api/auth/sign-in/email').send(owner.credentials).expect(200);
    const header = login.headers['set-cookie'];
    const cookies: string[] = Array.isArray(header) ? header : [header];
    const http = createServer(app);
    const sockets = initSocket(http);
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
    const client = io('http://127.0.0.1:' + (http.address() as AddressInfo).port, {
      reconnection: false,
      extraHeaders: { Origin: origin, Cookie: cookies.map((entry) => entry.split(';')[0]).join('; ') },
    });
    try {
      await vi.waitFor(() => expect(client.connected).toBe(true), { timeout: 3000 });
      const received = vi.fn();
      client.on('notification:created', received);
      await first.browser
        .post(path + '/applications')
        .send(application)
        .expect(201);
      await vi.waitFor(() => expect(received).toHaveBeenCalledOnce());
      const inbox = await browser.get('/api/v1/notifications').expect(200);
      expect(inbox.body.items[0]).toMatchObject({
        id: received.mock.calls[0][0].id,
        type: 'APPLICATION_SUBMITTED',
      });
      await browser.post('/api/auth/sign-out').send({}).expect(200);
      await vi.waitFor(() => expect(client.connected).toBe(false), { timeout: 3000 });
      await browser.get('/api/v1/me').expect(401);
      await owner.browser.get('/api/v1/me').expect(200);
    } finally {
      client.disconnect();
      await sockets.close();
    }
  });
});
