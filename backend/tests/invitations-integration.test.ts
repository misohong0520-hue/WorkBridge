/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 직접 의뢰를 보낸 사람과 받은 사람, 제삼자의 권한을 구분하고 중복 수락과 공고 변경을 검증한다.
 */

import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { prepareProfile } from './complete-profile.js';
import { testOwner } from './test-owner.js';
import { tradeDatabaseUrl } from './trade-database.js';

vi.mock('dotenv/config', () => ({}));
const path = '/api/v1/invitations';
const list = '/api/v1/me/invitations';
type Member = { id: string; browser: ReturnType<typeof request.agent> };

describe.runIf(process.env.WORKBRIDGE_TRADE_DIR !== undefined)('일반 회원 간 직접 의뢰', () => {
  let app: typeof import('../src/app.js').app;
  let db: typeof import('../src/lib/prisma.js');
  let owner: ReturnType<typeof testOwner>;
  let client: Member, worker: Member, other: Member;
  const ids: string[] = [];
  /** 회원마다 별도 요청 세션을 만들고 가입 시 선택한 활동과 사용자 ID를 검증에 사용한다. */
  async function signup(role: 'CLIENT' | 'FREELANCER') {
    const browser = request.agent(app).set('Origin', 'http://localhost:3000');
    const response = await browser
      .post('/api/auth/sign-up/email')
      .send({ email: randomUUID() + '@workbridge.test', password: randomUUID(), name: role })
      .expect(200);
    const id: string = response.body.user.id;
    ids.push(id);
    expect((await prepareProfile(browser, role)).status).toBe(201);
    return { id, browser };
  }
  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', tradeDatabaseUrl('app'));
    owner = testOwner();
    ({ app } = await import('../src/app.js'));
    db = await import('../src/lib/prisma.js');
    client = await signup('CLIENT');
    worker = await signup('FREELANCER');
    other = await signup('FREELANCER');
  }, 30000);
  afterAll(async () => {
    try {
      if (owner && ids.length) {
        const project = { ownerId: { in: ids } };
        // 테스트용 공고를 참조하는 계약과 지원서를 먼저 지우고 마지막에 이번 검사에서 만든 회원을 정리한다.
        await owner.$transaction([
          owner.contract.deleteMany({ where: { project } }),
          owner.application.deleteMany({ where: { project } }),
          owner.project.deleteMany({ where: project }),
          owner.user.deleteMany({ where: { id: { in: ids } } }),
        ]);
      }
    } finally {
      await Promise.all([owner?.$disconnect(), db?.prisma.$disconnect()]);
      vi.unstubAllEnvs();
    }
  });
  /** 지정 회원이 직접 의뢰에 연결할 모집 공고를 생성한다. 생략하면 기본 의뢰인이 게시한다. */
  async function open(publisher: Member = client) {
    const draft = await publisher.browser
      .post('/api/v1/projects')
      .send({
        title: '직접 의뢰',
        description: '웹사이트 개선',
        category: '개발',
        budget: 500000,
        duration: 8,
        deadline: new Date(Date.now() + 86400000).toISOString(),
      })
      .expect(201);
    const projectId: string = draft.body.id;
    const published = await publisher.browser
      .post('/api/v1/projects/' + projectId + '/publish')
      .expect(200);
    return {
      projectId,
      projectVersion: published.body.version as number,
      freelancerId: worker.id,
      message: '사용성 개선을 의뢰합니다.',
    };
  }
  it('처음 선택과 무관하게 공고 게시와 다른 회원의 공고 지원이 가능하고 자기 지원은 막는다', async () => {
    const publisher = await signup('FREELANCER');
    const applicant = await signup('CLIENT');
    await publisher.browser
      .patch('/api/v1/me/profile')
      .send({ companyName: '개인', industry: '교육' })
      .expect(200);
    const { projectId } = await open(publisher);
    const applyPath = '/api/v1/projects/' + projectId + '/applications';
    const proposal = { amount: 300000, duration: 7, message: '일정에 맞춰 지원합니다.' };
    await publisher.browser.post(applyPath).send(proposal).expect(403);
    await applicant.browser.post(applyPath).send(proposal).expect(409);
    await applicant.browser
      .patch('/api/v1/me/profile')
      .send({ category: '개발', skills: ['TypeScript'], hourlyRate: 50000, yearsExperience: 2 })
      .expect(200);
    await applicant.browser
      .post('/api/v1/me/portfolio')
      .send({ title: '작업 사례', url: 'https://example.com/showcase' })
      .expect(201);
    await applicant.browser.post(applyPath).send(proposal).expect(201);
    await applicant.browser.post(applyPath).send(proposal).expect(409);
    await applicant.browser.get(applyPath).expect(403);
    await publisher.browser.get(applyPath).expect(200);
    expect(await owner.application.count({ where: { projectId, freelancerId: applicant.id } })).toBe(1);
  });
  it('비회원, 시연 계정, 본인과 제3자의 접근을 막고 의뢰 철회와 거절은 한 번만 된다', async () => {
    const input = await open();
    await request(app).get(list).expect(401);
    for (const freelancerId of [client.id, 'wb-market-freelancer-01']) {
      await client.browser
        .post(path)
        .send({ ...input, freelancerId })
        .expect(403);
    }
    await worker.browser.post(path).send(input).expect(403);
    const first = await client.browser.post(path).send(input).expect(201);
    const id: string = first.body.id;
    await client.browser.post(path).send(input).expect(409);
    await other.browser.get(list).expect(200, []);
    // 제삼자가 HTTP 요청을 거치지 않고 DB에서 그 의뢰 번호를 직접 조회해도 행이 보이지 않아야 한다.
    expect(await db.withActor(other.id, (tx) => tx.invitation.count({ where: { id } }))).toBe(0);
    await other.browser.post(path + '/' + id + '/accept').expect(404);
    await worker.browser.post(path + '/' + id + '/withdraw').expect(404);
    expect((await owner.invitation.findUniqueOrThrow({ where: { id } })).status).toBe('PENDING');
    await client.browser.post(path + '/' + id + '/withdraw').expect(200);
    await worker.browser.post(path + '/' + id + '/accept').expect(409);
    const second = await client.browser
      .post(path)
      .send({ ...input, freelancerId: other.id })
      .expect(201);
    await other.browser.post(path + '/' + second.body.id + '/decline').expect(200);
    expect(await owner.contract.count({ where: { projectId: input.projectId } })).toBe(0);
  });
  it('공고 내용이 변경되면 이전 발송본으로 선정되지 않는다', async () => {
    const input = await open();
    const invite = await client.browser.post(path).send(input).expect(201);
    await client.browser
      .patch('/api/v1/projects/' + input.projectId)
      .send({ title: '바뀐 공고' })
      .expect(200);
    await worker.browser.post(path + '/' + invite.body.id + '/accept').expect(409);
    const result = await worker.browser.get(list).expect(200);
    expect(result.body).toContainEqual(
      expect.objectContaining({ id: invite.body.id, status: 'EXPIRED' }),
    );
  });
  it('동시 수락은 하나만 성공하며 기존 미선정 지원자와 의뢰인에게 알림을 보낸다', async () => {
    const input = await open();
    const projectId = input.projectId;
    await other.browser
      .post('/api/v1/projects/' + projectId + '/applications')
      .send({ amount: 100000, duration: 3, message: '지원합니다.' })
      .expect(201);
    const invite = await client.browser.post(path).send(input).expect(201);
    /** 같은 수신자와 의뢰 ID로 수락을 반복해 동시 요청 중 하나만 성공하는지 확인한다. */
    const accept = () => worker.browser.post(path + '/' + invite.body.id + '/accept');
    const attempts = await Promise.all([accept(), accept()]);
    expect(attempts.map((r) => r.status).sort()).toEqual([200, 409]);
    const contractId = attempts.find((r) => r.status === 200)?.body.contractId;
    expect(contractId).toBeTruthy();
    expect(await owner.contract.count({ where: { projectId } })).toBe(1);
    expect(await owner.contract.findUnique({ where: { id: contractId } })).toMatchObject({
      projectId,
      clientId: client.id,
      freelancerId: worker.id,
      status: 'NEGOTIATING',
      feeRate: 10,
    });
    expect(await owner.application.count({ where: { projectId, status: 'ACCEPTED' } })).toBe(1);
    expect(
      await owner.application.count({
        where: { projectId, status: 'REJECTED', freelancerId: other.id },
      }),
    ).toBe(1);
    expect(
      await owner.notification.count({ where: { recipientId: other.id, type: 'APPLICATION_REJECTED' } }),
    ).toBe(1);
    expect(
      await owner.notification.count({ where: { recipientId: client.id, type: 'INVITATION_ACCEPTED' } }),
    ).toBe(1);
    await worker.browser.get('/api/v1/contracts/' + contractId).expect(200);
    await client.browser.get('/api/v1/contracts/' + contractId).expect(200);
    expect((await client.browser.get(list)).body).toContainEqual(
      expect.objectContaining({ id: invite.body.id, status: 'ACCEPTED', contractId }),
    );
  });
});
