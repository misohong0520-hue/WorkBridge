/*
 * backend/tests는 화면에서 보내는 요청을 실제 서버와 일회용 PostgreSQL에 연결해 확인한다.
 * 이 파일은 계약 전 문의의 세 진입점, 메시지함 집계, 대화 당사자와 제삼자의 접근 범위를 비교한다.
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

vi.mock('dotenv/config', () => ({}));

const origin = 'http://localhost:3000';
const inquiries = '/api/v1/inquiries';
const projects = '/api/v1/projects/';
const inbox = '/api/v1/inbox';

/** 전송을 시도할 때마다 새 번호를 만든다. 재시도 검사는 반환된 요청을 그대로 다시 보낸다. */
const message = (text: string) => ({ requestId: randomUUID(), text });

describe.runIf(process.env.WORKBRIDGE_INTEGRATION === '1')('계약 전 문의와 통합 메시지함', () => {
  let app: typeof import('../src/app.js').app;
  let db: typeof import('../src/lib/prisma.js');

  // 실제 개발 DB나 외부 저장소가 연결되지 않도록 임시 실행기의 접속 정보부터 확인한다.
  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', tradeDatabaseUrl('app'));
    vi.stubEnv('S3_BUCKET', '');
    ({ app } = await import('../src/app.js'));
    db = await import('../src/lib/prisma.js');
  }, 30000);

  afterAll(async () => {
    await db?.prisma.$disconnect();
    vi.unstubAllEnvs();
  });

  /** 각 회원을 독립적으로 가입시킨다. 역할을 생략하면 기본 프로필 등록 전의 회원이다. */
  async function signup(role?: 'CLIENT' | 'FREELANCER') {
    const agent = request.agent(app).set('Origin', origin);
    const response = await agent
      .post('/api/auth/sign-up/email')
      .send({ email: randomUUID() + '@workbridge.test', password: randomUUID(), name: '문의 회원' })
      .expect(200);
    if (role) expect((await prepareProfile(agent, role)).status).toBe(201);
    const cookie = response
      .get('Set-Cookie')!
      .map((value: string) => value.split(';')[0])
      .join('; ');
    return { agent, id: response.body.user.id as string, cookie };
  }

  /** 서로 다른 두 회원을 준비하고 한 명이 게시한 공고에 다른 한 명이 문의한 대화 주소를 반환한다. */
  async function projectWithInquiry() {
    const owner = await signup('CLIENT');
    const worker = await signup('FREELANCER');
    const draft = await owner.agent
      .post('/api/v1/projects')
      .send({
        title: '예약 사이트 문의',
        description: '날짜별 수업 신청과 예약 명단 조회',
        category: '개발',
        budget: 500000,
        duration: 8,
        deadline: new Date(Date.now() + 86400000).toISOString(),
      })
      .expect(201);
    const projectId: string = draft.body.id;
    await owner.agent.post(projects + projectId + '/publish').expect(200);
    // 같은 공고의 문의 버튼을 연달아 눌러도 대화방이 여러 개 생기면 안 된다.
    const open = () => worker.agent.post(inquiries).send({ projectId }).expect(200);
    const [first, repeated] = await Promise.all([open(), open()]);
    const id: string = first.body.id;
    expect(repeated.body.id).toBe(id);
    return { owner, worker, projectId, id, path: inquiries + '/' + id + '/messages' };
  }

  it('미로그인·미등록·본인 문의와 상대를 바꾼 요청을 거절하고 빈 대화는 목록에 표시하지 않는다', async () => {
    const { owner, worker, projectId } = await projectWithInquiry();
    const visitor = await signup();
    await request(app).get(inbox).expect(401);
    await request(app).post(inquiries).send({ projectId }).expect(401);
    await visitor.agent.get(inbox).expect(200, { unreadCount: 0, items: [] });
    await visitor.agent.post(inquiries).send({ projectId }).expect(403);
    await owner.agent.post(inquiries).send({ projectId }).expect(403);
    await worker.agent.post(inquiries).send({ freelancerId: worker.id }).expect(403);
    await worker.agent.post(inquiries).send({ freelancerId: owner.id }).expect(404);
    await worker.agent.post(inquiries).send({ projectId, freelancerId: visitor.id }).expect(400);
    await worker.agent.post(inquiries).send({ projectId, memberId: visitor.id }).expect(400);
    await owner.agent.get(inbox).expect(200, { unreadCount: 0, items: [] });
    await owner.agent.post(projects + projectId + '/close').expect(200);
    await worker.agent.post(inquiries).send({ projectId }).expect(409);
  });

  it('공고 작성자가 지원자에게 먼저 연락해도 같은 공고의 다른 회원에게는 대화가 보이지 않는다', async () => {
    const { owner, worker, projectId, id, path } = await projectWithInquiry();
    const applicant = await signup('FREELANCER');
    const application = await applicant.agent
      .post(projects + projectId + '/applications')
      .send({ amount: 500000, duration: 8, message: '지원자 목록에서 문의를 확인합니다.' })
      .expect(201);
    const opened = await owner.agent
      .post(inquiries)
      .send({ applicationId: application.body.id })
      .expect(200);
    const applicantRoom: string = opened.body.id;
    expect(applicantRoom).not.toBe(id);
    // 지원자가 나중에 공고에서 문의를 열어도 작성자가 먼저 만든 방을 사용한다.
    await applicant.agent.post(inquiries).send({ projectId }).expect(200, { id: applicantRoom });
    const applicantPath = inquiries + '/' + applicantRoom + '/messages';
    await owner.agent.post(applicantPath).send(message('착수 가능한 날짜를 알려 주세요.')).expect(201);
    await worker.agent.get(applicantPath).expect(404);
    await applicant.agent.get(path).expect(404);
    expect((await applicant.agent.get(inbox).expect(200)).body.unreadCount).toBe(1);
    await worker.agent.get(inbox).expect(200, { unreadCount: 0, items: [] });
    // 프리랜서 두 명이 서로의 공개 프로필에서 연락할 때도 두 방향을 한 방으로 묶는다.
    const direct = await worker.agent.post(inquiries).send({ freelancerId: applicant.id }).expect(200);
    await applicant.agent
      .post(inquiries)
      .send({ freelancerId: worker.id })
      .expect(200, { id: direct.body.id });
  });

  it('지원자 목록에서 기존 공고 문의를 이어가고 선정 후에도 문의와 계약의 읽음 수를 분리한다', async () => {
    const { owner, worker, projectId, id, path } = await projectWithInquiry();
    const outsider = await signup('CLIENT');
    await worker.agent.post(path).send(message('일정 조율이 가능한가요?')).expect(201);
    const application = await worker.agent
      .post(projects + projectId + '/applications')
      .send({ amount: 500000, duration: 8, message: '예약 서비스를 구현하겠습니다.' })
      .expect(201);
    const applicationId: string = application.body.id;
    await outsider.agent.post(inquiries).send({ applicationId }).expect(404);
    await owner.agent.post(inquiries).send({ applicationId }).expect(200, { id });
    const selected = await owner.agent
      .post('/api/v1/applications/' + applicationId + '/accept')
      .expect(200);
    const contractId: string = selected.body.contractId;
    const contractPath = '/api/v1/contracts/' + contractId + '/messages';
    await worker.agent.post(contractPath).send(message('계약 범위를 확인해 주세요.')).expect(201);
    const list = await owner.agent.get(inbox).expect(200);
    expect(list.body.unreadCount).toBe(2);
    expect(list.body.items).toMatchObject([
      { id: contractId, kind: 'CONTRACT', unreadCount: 1, counterpart: { id: worker.id } },
      {
        id,
        kind: 'INQUIRY',
        unreadCount: 1,
        project: { id: projectId },
        lastMessage: '일정 조율이 가능한가요?',
      },
    ]);
    await owner.agent
      .patch(contractPath + '/read')
      .send({ sequence: 1 })
      .expect(200);
    expect((await owner.agent.get(inbox).expect(200)).body.unreadCount).toBe(1);
    // 선정되면 새 메시지는 계약에서 보내지만 이전 문의의 본문과 읽음 처리는 계속 사용할 수 있다.
    expect((await owner.agent.get(path).expect(200)).body).toMatchObject({
      readOnly: true,
      items: [{ text: '일정 조율이 가능한가요?' }],
    });
    await owner.agent.post(path).send(message('마감 후 발송')).expect(409);
    await owner.agent
      .patch(path + '/read')
      .send({ sequence: 1 })
      .expect(200);
    expect((await owner.agent.get(inbox).expect(200)).body.unreadCount).toBe(0);
    await outsider.agent.get(inbox).expect(200, { unreadCount: 0, items: [] });
  });

  it('프리랜서 프로필 문의는 공고 문의와 분리되며 40건을 넘어도 순번과 미확인 수를 보존한다', async () => {
    const { owner, worker, id } = await projectWithInquiry();
    const input = { freelancerId: worker.id };
    const direct = (await owner.agent.post(inquiries).send(input).expect(200)).body.id as string;
    expect(direct).not.toBe(id);
    await owner.agent.post(inquiries).send(input).expect(200, { id: direct });
    const path = inquiries + '/' + direct + '/messages';
    // 첫 페이지에 표시되지 않는 1번도 미확인 수에 포함되어야 한다. 본인이 보낸 답장은 제외한다.
    for (let i = 1; i <= 41; i++) {
      const sender = i % 2 ? owner : worker;
      await sender.agent
        .post(path)
        .send(message('작업 범위 ' + i))
        .expect(201);
    }
    const latest = (await worker.agent.get(path).expect(200)).body;
    expect(latest).toMatchObject({
      project: null,
      counterpart: { id: owner.id },
      nextBefore: 2,
      unreadCount: 21,
    });
    expect(latest.items.map((row: { sequence: number }) => row.sequence)).toEqual(
      Array.from({ length: 40 }, (_, index) => index + 2),
    );
    const earlier = await worker.agent.get(path).query({ before: latest.nextBefore }).expect(200);
    expect(earlier.body).toMatchObject({ items: [{ sequence: 1 }], nextBefore: null, unreadCount: 21 });
    await worker.agent
      .patch(path + '/read')
      .send({ sequence: 42 })
      .expect(400);
    await worker.agent
      .patch(path + '/read')
      .send({ sequence: 39 })
      .expect(200);
    await worker.agent
      .patch(path + '/read')
      .send({ sequence: 1 })
      .expect(200, { readThrough: 39 });
    expect((await worker.agent.get(inbox).expect(200)).body.unreadCount).toBe(1);
    expect((await owner.agent.get(path).expect(200)).body.otherReadThrough).toBe(39);
  }, 30000);

  it('문의 첨부와 대화 내역은 API와 DB 양쪽에서 참여자만 볼 수 있다', async () => {
    const { owner, worker, path, id } = await projectWithInquiry();
    const outsider = await signup('FREELANCER');
    /** 색만 다른 두 PNG를 만들어 같은 전송 번호로 파일을 바꾸는 경우를 재현한다. */
    const png = (background: string) =>
      sharp({ create: { width: 8, height: 8, channels: 3, background } })
        .png()
        .toBuffer();
    const image = await png('blue');
    const filePath = inquiries + '/' + id + '/attachments';
    const requestId = randomUUID();
    /** 동일 파일을 재전송할 때 발송 번호를 유지해 원본 하나만 남는지 본다. */
    const upload = () =>
      worker.agent.post(filePath).field('requestId', requestId).attach('file', image, 'sample.png');
    const first = await upload().expect(201);
    expect((await upload().expect(200)).body.id).toBe(first.body.id);
    // 파일 이름과 전송 번호가 같아도 실제 내용이 달라지면 재전송으로 인정하지 않는다.
    await worker.agent
      .post(filePath)
      .field('requestId', requestId)
      .attach('file', await png('red'), 'sample.png')
      .expect(409);
    expect(first.body.attachment).not.toHaveProperty('objectKey');
    expect(first.body).not.toHaveProperty('objectKey');
    expect(first.body).not.toHaveProperty('fileHash');
    const file = '/api/v1/inquiry-attachments/' + first.body.attachment.id + '/file';
    const preview = await owner.agent
      .get(file + '?preview=1')
      .expect(200)
      .expect('Content-Type', /image\/png/);
    expect(preview.body).toEqual(image);
    await outsider.agent.get(file).expect(404);
    await outsider.agent.get(path).expect(404);
    await outsider.agent.post(path).send(message('참여자 외 발송')).expect(404);
    await outsider.agent
      .patch(path + '/read')
      .send({ sequence: 1 })
      .expect(404);
    await owner.agent
      .patch(path + '/read')
      .send({ sequence: 1 })
      .expect(200);
    // API 검사와 별개로 제삼자의 DB 세션과 사용자 정보가 없는 연결에서 공개되는 행이 없는지 확인한다.
    const counts = await db.withActor(outsider.id, async (tx) => [
      await tx.inquiry.count({ where: { id } }),
      await tx.inquiryMessage.count({ where: { inquiryId: id } }),
      await tx.inquiryRead.count({ where: { inquiryId: id } }),
    ]);
    expect(counts).toEqual([0, 0, 0]);
    expect(await db.prisma.inquiryMessage.count({ where: { inquiryId: id } })).toBe(0);
  });

  it('동시 재전송을 한 건으로 저장하고 두 참여자에게만 메시지와 읽음 순번을 보낸다', async () => {
    const { owner, worker, path, id } = await projectWithInquiry();
    const outsider = await signup('CLIENT');
    const server = createServer(app);
    const { initSocket } = await import('../src/realtime/socket.js');
    const sockets = initSocket(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
    // 제삼자도 연결 성공을 확인해야 이벤트를 받지 못한 원인을 권한 제한으로 판단할 수 있다.
    const clients = [owner, worker, outsider].map(({ cookie }) =>
      io(url, {
        autoConnect: false,
        transports: ['websocket'],
        extraHeaders: { Cookie: cookie, Origin: origin },
      }),
    );
    try {
      await Promise.all(
        clients.map(
          (socket) =>
            new Promise<void>((resolve, reject) =>
              socket.once('connect', resolve).once('connect_error', reject).connect(),
            ),
        ),
      );
      // 회원마다 별도로 수신 기록을 남겨 발신자·수신자의 순번과 제삼자의 수신 차단을 비교한다.
      const events = clients.map((socket) => {
        const changed = vi.fn(),
          read = vi.fn();
        socket.on('inquiry:changed', changed).on('inquiry:read', read);
        return { changed, read };
      });
      const input = message('제작 일정 문의');
      const [first, repeated] = await Promise.all([
        worker.agent.post(path).send(input),
        worker.agent.post(path).send(input),
      ]);
      expect([first.status, repeated.status].sort()).toEqual([200, 201]);
      expect(first.body.id).toBe(repeated.body.id);
      await worker.agent
        .post(path)
        .send({ ...input, text: '다른 내용' })
        .expect(409);
      await owner.agent
        .patch(path + '/read')
        .send({ sequence: 1 })
        .expect(200);
      const expected = { inquiryId: id, sequence: 1 };
      for (const participant of events.slice(0, 2)) {
        await vi.waitFor(() => expect(participant.read).toHaveBeenCalledWith(expected));
        expect(participant.changed.mock.calls).toEqual([[expected]]);
      }
      expect(events[2].changed).not.toHaveBeenCalled();
      expect(events[2].read).not.toHaveBeenCalled();
    } finally {
      clients.forEach((socket) => socket.disconnect());
      await sockets.close();
    }
  });
});
