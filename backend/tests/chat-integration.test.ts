/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 공고 선정 전후의 알림, 당사자 대화와 첨부, 협상 종료 후 새 계약의 접근 경계를 검증한다.
 */

import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import sharp from 'sharp';
import { io } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { prepareProfile } from './complete-profile.js';
import { tradeDatabaseUrl } from './trade-database.js';

type Agent = ReturnType<typeof request.agent>;
type Member = { id: string; agent: Agent; cookie: string };
const projects = '/api/v1/projects/';
const contracts = '/api/v1/contracts/';
const offer = { amount: 150000, duration: 8, scope: '계약 작업 범위와 테스트', version: 0 };
const notifications = '/api/v1/notifications';
const origin = 'http://localhost:3000';

describe.runIf(process.env.WORKBRIDGE_INTEGRATION === '1')(
  '대화, 알림, 계약 단계의 접근 제어와 일관성',
  () => {
    let app: typeof import('../src/app.js').app;
    let db: typeof import('../src/lib/prisma.js');
    let client: Member, worker: Member, outsider: Member;
    const members: Member[] = [];
    /** 역할에 맞는 회원을 가입시키고 해당 회원의 세션을 유지할 요청 도구를 준비한다. */
    async function register(role: 'CLIENT' | 'FREELANCER') {
      const agent = request.agent(app).set('Origin', origin);
      const signup = await agent
        .post('/api/auth/sign-up/email')
        .send({ name: role, email: randomUUID() + '@example.com', password: randomUUID() })
        .expect(200);
      const member = {
        id: signup.body.user.id as string,
        agent,
        cookie: signup
          .get('Set-Cookie')!
          .map((value: string) => value.split(';')[0])
          .join('; '),
      };
      members.push(member);
      const created = await prepareProfile(agent, role);
      expect([200, 201]).toContain(created.status);
      return member;
    }

    beforeAll(async () => {
      vi.stubEnv('DATABASE_URL', tradeDatabaseUrl('app'));
      vi.stubEnv('BETTER_AUTH_SECRET', randomUUID() + randomUUID());
      vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:4000');
      vi.stubEnv('FRONTEND_ORIGIN', origin);
      vi.stubEnv('S3_BUCKET', '');
      // 앱이 처음 불러올 때 접속 정보를 읽으므로 임시 DB와 인증 설정을 먼저 지정한다.
      ({ app } = await import('../src/app.js'));
      db = await import('../src/lib/prisma.js');
      client = await register('CLIENT');
      worker = await register('FREELANCER');
      outsider = await register('FREELANCER');
    }, 30000);

    afterAll(async () => {
      await db?.prisma.$disconnect();
      vi.unstubAllEnvs();
    });

    /** 의뢰인 계정으로 지원자를 받을 공고를 만들고 모집을 시작한다. */
    async function openProject() {
      const draft = await client.agent
        .post('/api/v1/projects')
        .send({
          title: '채팅 테스트 ' + randomUUID(),
          description: '지원과 계약 내역 테스트',
          category: '웹',
          duration: 14,
          budget: 150000,
          deadline: new Date(Date.now() + 86400000).toISOString(),
          skills: ['React'],
        })
        .expect(201);
      const path = projects + draft.body.id;
      await client.agent.post(path + '/publish').expect(200);
      return path;
    }
    /** 지정한 회원의 쿠키로 공고에 지원해 이후 선정과 거절을 검증할 지원서를 남긴다. */
    async function apply(path: string, member: Member) {
      const response = await member.agent
        .post(path + '/applications')
        .send({ amount: 150000, duration: 8, message: '프로젝트 지원 테스트입니다.' })
        .expect(201);
      return '/api/v1/applications/' + response.body.id;
    }
    /** 공고와 선정할 회원을 지정해 대화를 시작할 수 있는 계약을 만든다. */
    async function selectWorker(project: string, member: Member = worker) {
      const selected = await client.agent.post((await apply(project, member)) + '/accept').expect(200);
      return contracts + selected.body.contractId;
    }

    it('거절 뒤 마감도 알리며 페이지 밖 읽음과 이후 새 알림을 분리한다', async () => {
      const project = await openProject();
      await client.agent
        .post((await apply(project, worker)) + '/reject')
        .send({ reason: '직접 거절' })
        .expect(200);
      await apply(project, outsider);
      await client.agent.post(project + '/close').expect(200);
      const rows = await worker.agent.get(notifications).expect(200);
      expect(rows.body.items.map((row: { type: string }) => row.type)).toEqual(
        expect.arrayContaining(['PROJECT_CLOSED', 'APPLICATION_REJECTED']),
      );
      const { notify } = await import('../src/modules/notifications/notification.service.js');
      await db.withActor(client.id, (tx) =>
        notify(
          tx,
          Array.from({ length: 24 }, (_, i) => ({
            recipientId: worker.id,
            title: '과거 알림',
            message: '테스트',
            link: '/me/applications',
            type: 'TEST',
            eventKey: 'test:' + i,
          })),
        ),
      );
      const page = await worker.agent.get(notifications).expect(200);
      expect(page.body.nextCursor).toBeTruthy();
      const payload = { throughId: page.body.items[0].id };
      await outsider.agent
        .patch(notifications + '/read-all')
        .send(payload)
        .expect(404);
      await db.withActor(client.id, (tx) =>
        notify(tx, [
          {
            recipientId: worker.id,
            title: '새 알림',
            message: '테스트',
            link: '/me/applications',
            type: 'TEST',
            eventKey: 'test:new',
          },
        ]),
      );
      const result = await worker.agent
        .patch(notifications + '/read-all')
        .send(payload)
        .expect(200);
      expect(result.body).toEqual({ count: page.body.unreadCount, unreadCount: 1 });
      await worker.agent
        .patch(notifications + '/read-all')
        .send(payload)
        .expect(200, { count: 0, unreadCount: 1 });
    });

    it('실시간 대화에서 대상자, 순서, 재전송, 읽음과 파일을 검증한다', async () => {
      const path = await selectWorker(await openProject());
      const contractId = path.slice(contracts.length);
      const server = createServer(app);
      const { initSocket } = await import('../src/realtime/socket.js');
      const sockets = initSocket(server);
      // 포트 0을 넘기면 운영체제가 빈 포트를 지정한다. 연결할 때 server.address()에서 실제 번호를 읽는다.
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      /** 회원별 세션으로 소켓을 열어 당사자와 다른 회원이 받는 이벤트를 구별한다. */
      const connect = (member: Member) =>
        io('http://127.0.0.1:' + (server.address() as AddressInfo).port, {
          autoConnect: false,
          transports: ['websocket'],
          extraHeaders: { Cookie: member.cookie, Origin: origin },
        });
      const permitted = connect(worker);
      const other = connect(outsider);
      try {
        // 제삼자도 연결된 상태에서 메시지를 보내야, 수신하지 못한 이유가 연결 실패 때문일 가능성을 배제할 수 있다.
        await Promise.all(
          [permitted, other].map(
            (socket) =>
              new Promise<void>((resolve, reject) =>
                socket.once('connect', resolve).once('connect_error', reject).connect(),
              ),
          ),
        );
        const denied = vi.fn(),
          received = vi.fn();
        other.on('chat:changed', denied);
        permitted.on('chat:changed', received);
        const text = { text: '실시간 알림 확인', requestId: randomUUID() };
        /** 동일한 메시지를 같은 식별자로 재전송해 한 번만 저장되는지 확인할 요청을 만든다. */
        const submit = () => client.agent.post(path + '/messages').send(text);
        const [a, b] = await Promise.all([submit(), submit()]);
        // 먼저 저장한 요청은 생성(201), 재시도는 기존 메시지 반환(200)이다. 어느 쪽이 먼저 끝나도 ID는 같아야 한다.
        expect([a.status, b.status].sort()).toEqual([200, 201]);
        expect(a.body.id).toEqual(b.body.id);
        await vi.waitFor(() => expect(received).toHaveBeenCalledWith({ contractId, sequence: 1 }));
        expect(denied).not.toHaveBeenCalled();
        await outsider.agent.get(path + '/messages').expect(404);
        await outsider.agent
          .post(path + '/messages')
          .send(text)
          .expect(404);
        // API를 우회해 DB에 직접 물어봐도 행별 접근 정책이 제삼자에게 대화를 한 건도 보여 주지 않아야 한다.
        expect(
          await db.withActor(outsider.id, (tx) => tx.chatMessage.count({ where: { contractId } })),
        ).toBe(0);
        await client.agent
          .post(path + '/attachments')
          .field('requestId', randomUUID())
          .attach('file', Buffer.from('wrong'), { filename: 'x.png', contentType: 'image/png' })
          .expect(400);
        const file = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'blue' } })
          .png()
          .toBuffer();
        await client.agent
          .post(path + '/attachments')
          .field('requestId', randomUUID())
          .attach('file', file.subarray(0, -28), 'broken.png')
          .expect(400);
        const attachment = await client.agent
          .post(path + '/attachments')
          .field('requestId', randomUUID())
          .attach('file', file, { filename: 'x.png', contentType: 'image/png' })
          .expect(201);
        const url = '/api/v1/attachments/' + attachment.body.attachment.id + '/file';
        await outsider.agent.get(url).expect(404);
        await worker.agent
          .get(url + '?preview=1')
          .expect(200)
          .expect('Content-Type', /image\/png/);
        await worker.agent
          .patch(path + '/messages/read')
          .send({ sequence: 3 })
          .expect(400);
        await worker.agent
          .patch(path + '/messages/read')
          .send({ sequence: 2 })
          .expect(200);
        await worker.agent
          .patch(path + '/messages/read')
          .send({ sequence: 1 })
          .expect(200);
        const page = await worker.agent.get(path + '/messages').expect(200);
        expect(page.body).toMatchObject({ unreadCount: 0, readThrough: 2 });
        expect(page.body.items).toHaveLength(2);
        expect((await client.agent.get(path + '/messages')).body.otherReadThrough).toBe(2);
      } finally {
        permitted.disconnect();
        other.disconnect();
        await sockets.close();
      }
    });

    it('거절된 안을 막고 채팅 및 서명한 버전의 PDF만 허용한다', async () => {
      const path = await selectWorker(await openProject());
      const first = await worker.agent
        .post(path + '/offers')
        .send(offer)
        .expect(201);
      const target = '/api/v1/offers/' + first.body.id;
      await worker.agent.post(target + '/reject').expect(403);
      await client.agent.post(target + '/reject').expect(200);
      await client.agent.post(target + '/accept').expect(409);
      const next = await worker.agent
        .post(path + '/offers')
        .send({ ...offer, amount: 123456, version: 1 })
        .expect(201);
      const accepted = await client.agent.post('/api/v1/offers/' + next.body.id + '/accept').expect(200);
      expect(accepted.body).toMatchObject({ amount: 123456, version: 2 });
      const messages = await client.agent.get(path + '/messages').expect(200);
      expect(messages.body.items).toContainEqual(expect.objectContaining({ offerId: next.body.id }));
      const sign = { name: '서명자', version: 2, consent: true };
      // 형식만 PNG인 그림을 거절한 뒤 같은 사람의 정상 서명은 그대로 받아야 한다.
      await worker.agent
        .post(path + '/signatures')
        .send({ ...sign, drawing: 'data:image/png;base64,iVBORw0KGgoAAAAA' })
        .expect(400);
      const png = await sharp({ create: { width: 88, height: 12, channels: 4, background: '#234567' } })
        .png()
        .toBuffer();
      const drawing = 'data:image/png;base64,' + png.toString('base64');
      await worker.agent
        .post(path + '/signatures')
        .send({ ...sign, drawing })
        .expect(200);
      await worker.agent.get(path + '/pdf').expect(409);
      await client.agent
        .post(path + '/signatures')
        .send(sign)
        .expect(200);
      await outsider.agent.get(path + '/pdf').expect(404);
      const pdf = await worker.agent
        .get(path + '/pdf')
        .expect(200)
        .expect('Cache-Control', 'private, no-store')
        .expect('Content-Disposition', 'attachment; filename=WorkBridge-contract.pdf')
        .expect('Content-Type', /pdf/);
      expect(Buffer.from(pdf.body).subarray(0, 5).toString()).toBe('%PDF-');
      // 이 계약은 한쪽만 자필로 서명했다. 계약 상세 JSON은 원본 그림을 보내지 않는다.
      expect(
        Buffer.from(pdf.body)
          .toString('latin1')
          .match(/\/Subtype\s*\/Image\b/g),
      ).toHaveLength(1);
      const detail = await client.agent.get(path).expect(200);
      expect(detail.body.signatures).toHaveLength(2);
      for (const entry of detail.body.signatures) expect(entry).not.toHaveProperty('drawing');
      await client.agent
        .post(path + '/end-negotiation')
        .send({ version: 2, reason: '늦은 요청' })
        .expect(409);
    });

    it('협상 종료 후 새 선정자의 대화와 종료된 협상을 분리한다', async () => {
      const project = await openProject();
      const path = await selectWorker(project);
      await worker.agent
        .post(path + '/end-negotiation')
        .send({ version: 0, reason: '일정 조율 실패' })
        .expect(200);
      await client.agent
        .post(path + '/messages')
        .send({ text: '종료 후 메시지', requestId: randomUUID() })
        .expect(409);
      const next = await selectWorker(project, outsider);
      expect(path).not.toBe(next);
      await worker.agent.get(next + '/messages').expect(404);
      const details = await client.agent.get(next).expect(200);
      await client.agent
        .post(project + '/cancel')
        .send({ contractId: details.body.id, version: 0, reason: '프로젝트 종료' })
        .expect(200);
      expect((await client.agent.get(next)).body.status).toBe('CANCELLED');
    });
  },
);
