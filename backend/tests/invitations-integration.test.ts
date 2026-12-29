/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 직접 의뢰 API의 권한·동시 처리 결과와 예약·만료·이력 조회를 DB의 공고·지원서·계약·알림과 대조한다.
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
const history = list + '/history';
type Member = { id: string; browser: ReturnType<typeof request.agent> };

/** 이력은 회원별로 달라진다. 조회 조건을 전달하고 공용 캐시에 저장되지 않는 응답인지 확인한다. */
async function readHistory(member: Member, query: Record<string, string> = {}) {
  const response = await member.browser
    .get(history)
    .query(query)
    .expect('Cache-Control', 'private, no-store')
    .expect(200);
  return response.body;
}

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
  /** 지정 회원이 직접 의뢰할 공고를 게시한다. 시작일을 지정하면 예약하고, 생략하면 즉시 모집한다. */
  async function open(publisher: Member = client, startsAt?: Date) {
    const draft = await publisher.browser
      .post('/api/v1/projects')
      .send({
        title: '직접 의뢰',
        description: '웹사이트 개선',
        category: '개발',
        budget: 500000,
        duration: 8,
        startsAt: startsAt?.toISOString(),
        deadline: new Date((startsAt?.getTime() ?? Date.now()) + 86400000).toISOString(),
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
  /** 검사마다 새 공고를 열어 같은 회원의 이전 의뢰가 발송과 응답에 영향을 주지 않도록 한다. */
  async function inviteWorker() {
    const input = await open();
    const sent = await client.browser
      .post(path)
      .send(input)
      .expect('Cache-Control', 'private, no-store')
      .expect(201);
    return { input, id: sent.body.id as string };
  }
  /** 의뢰를 받은 회원이 공고와 다른 조건으로 직접 지원한다. 나중에 비교할 원본과 지원서 번호를 돌려준다. */
  async function applyAfterInvitation() {
    const invitation = await inviteWorker();
    const proposal = { amount: 370000, duration: 5, message: '제안한 일정에 맞춰 개선합니다.' };
    const submitted = await worker.browser
      .post('/api/v1/projects/' + invitation.input.projectId + '/applications')
      .send(proposal)
      .expect(201);
    return { ...invitation, proposal, applicationId: submitted.body.id as string };
  }
  /** 의뢰 번호가 같은 알림만 대조한다. 발송 한 번과 최종 결과 한 번 외에 추가 알림이 생기면 실패한다. */
  async function expectInvitationNotices(
    id: string,
    recipientId: string,
    result: 'INVITATION_ACCEPTED' | 'INVITATION_DECLINED' | 'INVITATION_WITHDRAWN',
  ) {
    const notices = await owner.notification.findMany({
      where: { eventKey: { endsWith: ':' + id } },
      select: { recipientId: true, type: true },
    });
    expect(notices).toHaveLength(2);
    expect(notices).toContainEqual({ recipientId, type: 'INVITATION_SENT' });
    expect(notices).toContainEqual({
      recipientId: result === 'INVITATION_WITHDRAWN' ? recipientId : client.id,
      type: result,
    });
  }
  /** 같은 시각에 보낸 의뢰 12건 중 번호가 가장 큰 공고만 수정해, 만료 판정과 페이지 순서를 함께 검사한다. */
  async function seedHistory(sender: Member, receiver: Member) {
    const createdAt = new Date();
    const prefix = randomUUID();
    const invitationIds = Array.from(
      { length: 12 },
      (_, index) => prefix + '-' + String(index).padStart(2, '0'),
    );
    await owner.project.createMany({
      data: invitationIds.map((id) => ({
        id: 'project-' + id,
        ownerId: sender.id,
        title: '페이지 경계',
        description: '동일 시각 직접 의뢰',
        category: '개발',
        budget: 300000,
        duration: 10,
        deadline: new Date(createdAt.getTime() + 86400000),
        status: 'OPEN' as const,
        version: id === invitationIds.at(-1) ? 2 : 1,
      })),
    });
    await owner.invitation.createMany({
      data: invitationIds.map((id) => ({
        id,
        createdAt,
        clientId: sender.id,
        freelancerId: receiver.id,
        projectId: 'project-' + id,
        projectVersion: 1,
        message: '이력 정렬과 페이지 기준을 확인합니다.',
      })),
    });
    return invitationIds;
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
    await request(app).post(path).send(input).expect(401);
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
    const unrelated = await other.browser.get(list).expect(200);
    expect(unrelated.body).not.toContainEqual(expect.objectContaining({ id }));
    // 제삼자가 HTTP 요청을 거치지 않고 DB에서 그 의뢰 번호를 직접 조회해도 행이 보이지 않아야 한다.
    expect(await db.withActor(other.id, (tx) => tx.invitation.count({ where: { id } }))).toBe(0);
    await request(app)
      .post(path + '/' + id + '/accept')
      .expect(401);
    await other.browser.post(path + '/' + id + '/accept').expect(404);
    await client.browser.post(path + '/' + id + '/accept').expect(404);
    await client.browser.post(path + '/' + id + '/decline').expect(404);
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
  it('의뢰 이력은 로그인 후에만 조회할 수 있고 잘못된 필터와 임의 회원 지정은 거부한다', async () => {
    await request(app).get(history).expect(401);
    for (const query of [
      { direction: 'all' },
      { status: 'UNKNOWN' },
      { cursor: '잘못된 번호' },
      { userId: worker.id },
    ]) {
      const invalid = await client.browser.get(history).query(query).expect(400);
      expect(invalid.body.code).toBe('INVALID_INPUT');
    }
  });
  it('유효한 대기 의뢰에만 조건을 보여 주며 거절 후 공고가 삭제돼도 당사자의 응답 기록이 남는다', async () => {
    const { input, id } = await inviteWorker();
    const { budget, duration, deadline } = await owner.project.findUniqueOrThrow({
      where: { id: input.projectId },
    });
    const pending = expect.objectContaining({
      ...input,
      id,
      clientId: client.id,
      status: 'PENDING',
      respondedAt: null,
      expirationReason: null,
      projectAvailable: true,
      terms: { budget, duration, deadline: deadline.toISOString() },
    });
    expect((await readHistory(client, { direction: 'sent', status: 'PENDING' })).items).toContainEqual(
      pending,
    );
    expect(
      (await readHistory(worker, { direction: 'received', status: 'PENDING' })).items,
    ).toContainEqual(pending);
    expect((await readHistory(other)).items).not.toContainEqual(expect.objectContaining({ id }));
    await worker.browser
      .post(path + '/' + id + '/decline')
      .expect('Cache-Control', 'private, no-store')
      .expect(200);
    await client.browser.delete('/api/v1/projects/' + input.projectId).expect(200);
    const declined = await readHistory(worker, { direction: 'received', status: 'DECLINED' });
    expect(declined.items).toContainEqual(
      expect.objectContaining({
        id,
        status: 'DECLINED',
        expirationReason: null,
        respondedAt: expect.any(String),
        title: '삭제된 프로젝트',
        projectAvailable: false,
        terms: null,
        message: input.message,
      }),
    );
  });
  it('같은 시각의 의뢰는 만료를 걸러낸 뒤 10건씩 조회하고 기준 의뢰가 처리돼도 다음 항목을 유지한다', async () => {
    // 이력 수를 정확히 비교할 수 있게 두 회원을 새로 만들고 다른 검사의 공고와 분리한다.
    const sender = await signup('CLIENT');
    const receiver = await signup('FREELANCER');
    const invitationIds = await seedHistory(sender, receiver);
    const query = { direction: 'received', status: 'PENDING' };
    const expected = invitationIds
      .slice(0, -1)
      .reverse()
      .map((id) => ({ id }));
    const first = await readHistory(receiver, query);
    const cursor = expected[9].id;
    expect(first).toMatchObject({ items: expected.slice(0, 10), nextCursor: cursor });
    // 기존 전체 조회 경로는 페이지 제한을 적용하지 않고 만료된 1건까지 보여 준다.
    const all = await receiver.browser.get(list).expect(200);
    expect(all.body).toHaveLength(invitationIds.length);
    expect(all.body[0]).toMatchObject({ id: invitationIds.at(-1), status: 'EXPIRED' });
    expect(await readHistory(receiver, { direction: 'sent' })).toEqual({ items: [], nextCursor: null });
    expect(await readHistory(sender, { direction: 'received' })).toEqual({
      items: [],
      nextCursor: null,
    });
    await sender.browser.post(path + '/' + cursor + '/withdraw').expect(200);
    expect(await readHistory(receiver, { ...query, cursor })).toMatchObject({
      items: expected.slice(10),
      nextCursor: null,
    });
    // 처리한 한 건만 빠져 정확히 10건이 남았으므로 추가 페이지를 표시하지 않는다.
    expect(await readHistory(receiver, query)).toMatchObject({
      items: expected.filter(({ id }) => id !== cursor),
      nextCursor: null,
    });
    for (const [member, direction] of [
      [other, 'received'],
      [sender, 'received'],
      [receiver, 'sent'],
    ] as const) {
      const invalid = await member.browser.get(history).query({ cursor, direction }).expect(400);
      expect(invalid.body.code).toBe('INVALID_CURSOR');
    }
  });
  it('시작 전에는 의뢰를 차단하고 게시 작업이 늦으면 실제 모집 시각에 버전을 한 번 올려 발송한다', async () => {
    const input = await open(client, new Date(Date.now() + 2 * 86400000));
    const where = { id: input.projectId };
    const early = await client.browser.post(path).send(input).expect(409);
    expect(early.body.code).toBe('NOT_STARTED');
    expect(await owner.invitation.count({ where: { projectId: input.projectId } })).toBe(0);
    // 정기 게시 작업이 아직 실행되지 않은 상태에서 시작 시각만 지나도록 바꾼다.
    const scheduled = await owner.project.update({
      where,
      data: { startsAt: new Date(Date.now() - 1000) },
    });
    expect(scheduled).toMatchObject({ status: 'SCHEDULED', version: input.projectVersion });
    const sent = await client.browser.post(path).send(input).expect(201);
    const projectVersion = input.projectVersion + 1;
    expect(await owner.project.findUniqueOrThrow({ where })).toMatchObject({
      status: 'OPEN',
      version: projectVersion,
    });
    expect(await owner.invitation.findUniqueOrThrow({ where: { id: sent.body.id } })).toMatchObject({
      projectVersion,
      status: 'PENDING',
    });
    const accepted = await worker.browser.post(path + '/' + sent.body.id + '/accept').expect(200);
    const records = await readHistory(worker, { direction: 'received', status: 'ACCEPTED' });
    expect(records.items).toContainEqual(
      expect.objectContaining({
        id: sent.body.id,
        status: 'ACCEPTED',
        projectVersion,
        contractId: accepted.body.contractId,
        terms: null,
        expirationReason: null,
        respondedAt: expect.any(String),
      }),
    );
  });
  it('공고 내용이 변경되면 이전 발송본으로 선정되지 않는다', async () => {
    const { input, id } = await inviteWorker();
    const updated = await client.browser
      .patch('/api/v1/projects/' + input.projectId)
      .send({ title: '바뀐 공고' })
      .expect(200);
    await worker.browser.post(path + '/' + id + '/accept').expect(409);
    const result = await worker.browser
      .get(list)
      .expect('Cache-Control', 'private, no-store')
      .expect(200);
    const changed = expect.objectContaining({
      id,
      status: 'EXPIRED',
      expirationReason: 'PROJECT_CHANGED',
      terms: null,
      projectAvailable: true,
    });
    expect(result.body).toContainEqual(changed);
    expect((await readHistory(worker, { status: 'EXPIRED' })).items).toContainEqual(changed);
    // 같은 사람에게 다시 보내려면 변경한 공고의 최신 버전을 사용해야 한다.
    await client.browser.post(path).send(input).expect(409);
    await client.browser
      .post(path)
      .send({ ...input, projectVersion: updated.body.version })
      .expect(201);
  });
  it.each([
    { action: '마감', status: 409 },
    { action: '삭제', status: 404 },
  ])(
    '공고 $action 뒤에는 기존 의뢰를 수락하거나 새 의뢰를 발송할 수 없다',
    async ({ action, status }) => {
      const { input, id } = await inviteWorker();
      const projectId = input.projectId;
      const projectPath = '/api/v1/projects/' + projectId;
      if (action === '마감') await client.browser.post(projectPath + '/close').expect(200);
      else await client.browser.delete(projectPath).expect(200);
      await worker.browser.post(path + '/' + id + '/accept').expect(status);
      const expired = await readHistory(worker, { direction: 'received', status: 'EXPIRED' });
      expect(expired.items).toContainEqual(
        expect.objectContaining({
          id,
          status: 'EXPIRED',
          terms: null,
          projectAvailable: action === '마감',
          expirationReason: action === '마감' ? 'RECRUITMENT_ENDED' : 'PROJECT_UNAVAILABLE',
        }),
      );
      await client.browser
        .post(path)
        .send({ ...input, freelancerId: other.id })
        .expect(status);
      expect(await owner.contract.count({ where: { projectId } })).toBe(0);
      expect(await owner.application.count({ where: { projectId } })).toBe(0);
      expect(await owner.invitation.count({ where: { projectId } })).toBe(1);
    },
  );
  it('두 명에게 동시에 발송해도 한 명만 받으며 거절한 회원에게 같은 조건으로 다시 보낼 수 없다', async () => {
    const input = await open();
    const recipients = [worker, other];
    const attempts = await Promise.all(
      recipients.map(({ id }) => client.browser.post(path).send({ ...input, freelancerId: id })),
    );
    expect(attempts.map((attempt) => attempt.status).sort()).toEqual([201, 409]);
    // 먼저 잠금을 얻은 요청이 매번 다를 수 있으므로 성공한 응답과 실제 수신자를 짝지어 확인한다.
    const sentIndex = attempts.findIndex((attempt) => attempt.status === 201);
    const recipient = recipients[sentIndex];
    const id: string = attempts[sentIndex].body.id;
    await recipient.browser.post(path + '/' + id + '/decline').expect(200);
    await client.browser
      .post(path)
      .send({ ...input, freelancerId: recipient.id })
      .expect(409);
    expect(await owner.invitation.findMany({ where: { projectId: input.projectId } })).toMatchObject([
      { id, freelancerId: recipient.id, status: 'DECLINED', contractId: null },
    ]);
    await expectInvitationNotices(id, recipient.id, 'INVITATION_DECLINED');
  });
  it('수락과 철회가 겹치면 한 결정만 남고 계약과 알림도 그 결과와 일치한다', async () => {
    const { input, id } = await inviteWorker();
    const [accept, withdraw] = await Promise.all([
      worker.browser.post(path + '/' + id + '/accept'),
      client.browser.post(path + '/' + id + '/withdraw'),
    ]);
    expect([accept.status, withdraw.status].sort()).toEqual([200, 409]);
    const accepted = accept.status === 200;
    const where = { projectId: input.projectId };
    const invitation = await owner.invitation.findUniqueOrThrow({ where: { id } });
    expect(invitation).toMatchObject({
      status: accepted ? 'ACCEPTED' : 'WITHDRAWN',
      respondedAt: expect.any(Date),
      contractId: accepted ? expect.any(String) : null,
    });
    // 수락이 먼저 확정됐을 때만 지원서 한 건이 선정되고 응답에 담긴 계약 번호가 DB에 남는다.
    expect(await owner.contract.findMany({ where, select: { id: true } })).toEqual(
      accepted ? [{ id: accept.body.contractId }] : [],
    );
    if (accepted) expect(invitation.contractId).toBe(accept.body.contractId);
    expect(await owner.application.findMany({ where, select: { status: true } })).toEqual(
      accepted ? [{ status: 'ACCEPTED' }] : [],
    );
    await expectInvitationNotices(
      id,
      worker.id,
      accepted ? 'INVITATION_ACCEPTED' : 'INVITATION_WITHDRAWN',
    );
  });
  it('의뢰를 받은 뒤 일반 지원하고 의뢰를 수락하면 기존 지원서 번호와 제안 조건을 보존한다', async () => {
    const { input, id, proposal, applicationId } = await applyAfterInvitation();
    const accepted = await worker.browser.post(path + '/' + id + '/accept').expect(200);
    const where = { projectId: input.projectId };
    expect(await owner.application.findMany({ where })).toMatchObject([
      { id: applicationId, freelancerId: worker.id, ...proposal, status: 'ACCEPTED' },
    ]);
    expect(await owner.contract.findMany({ where })).toMatchObject([
      { id: accepted.body.contractId, applicationId, freelancerId: worker.id },
    ]);
    await expectInvitationNotices(id, worker.id, 'INVITATION_ACCEPTED');
  });
  it('일반 지원을 직접 거절하면 같은 회원의 의뢰도 철회되고 다른 사람에게 보낼 수 있다', async () => {
    const { input, id, applicationId } = await applyAfterInvitation();
    const reason = '이번 작업의 일정과 맞지 않습니다.';
    await client.browser
      .post('/api/v1/applications/' + applicationId + '/reject')
      .send({ reason })
      .expect(200);
    await worker.browser.post(path + '/' + id + '/accept').expect(409);
    expect(await owner.invitation.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'WITHDRAWN',
      respondedAt: expect.any(Date),
      contractId: null,
    });
    expect(await owner.application.findUniqueOrThrow({ where: { id: applicationId } })).toMatchObject({
      status: 'REJECTED',
      rejectionReason: reason,
    });
    expect(await owner.contract.count({ where: { projectId: input.projectId } })).toBe(0);
    await expectInvitationNotices(id, worker.id, 'INVITATION_WITHDRAWN');
    expect(
      await owner.notification.count({
        where: {
          recipientId: worker.id,
          type: 'APPLICATION_REJECTED',
          eventKey: 'rejected:' + applicationId,
        },
      }),
    ).toBe(1);
    await client.browser
      .post(path)
      .send({ ...input, freelancerId: other.id })
      .expect(201);
  });
  it('과거에 남은 거절 지원자의 대기 의뢰는 만료로 보여 주고 다음 발송 때 철회한다', async () => {
    const { input, id, applicationId } = await applyAfterInvitation();
    // 지원서만 거절되고 직접 의뢰는 그대로 남던 과거 데이터를 임시 DB에서 재현한다.
    await owner.application.update({
      where: { id: applicationId },
      data: { status: 'REJECTED', rejectionReason: '이전 거절 기록' },
    });
    const expired = await readHistory(worker, { status: 'EXPIRED' });
    expect(expired.items).toContainEqual(
      expect.objectContaining({
        id,
        status: 'EXPIRED',
        expirationReason: 'APPLICATION_REJECTED',
        terms: null,
      }),
    );
    await worker.browser.post(path + '/' + id + '/accept').expect(409);
    await worker.browser.post(path + '/' + id + '/decline').expect(409);
    await client.browser.post(path + '/' + id + '/withdraw').expect(409);
    expect(await owner.invitation.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'PENDING',
    });
    await client.browser
      .post(path)
      .send({ ...input, freelancerId: other.id })
      .expect(201);
    expect(await owner.contract.count({ where: { projectId: input.projectId } })).toBe(0);
    await expectInvitationNotices(id, worker.id, 'INVITATION_WITHDRAWN');
    const withdrawn = await readHistory(client, { direction: 'sent', status: 'WITHDRAWN' });
    expect(withdrawn.items).toContainEqual(
      expect.objectContaining({
        id,
        status: 'WITHDRAWN',
        expirationReason: null,
        terms: null,
        respondedAt: expect.any(String),
      }),
    );
  });
  it('동시 수락은 하나만 성공하며 기존 미선정 지원자와 의뢰인에게 알림을 보낸다', async () => {
    const input = await open();
    const projectId = input.projectId;
    const submitted = await other.browser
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
      await owner.notification.count({
        where: {
          recipientId: other.id,
          type: 'APPLICATION_REJECTED',
          eventKey: 'rejected:' + submitted.body.id,
        },
      }),
    ).toBe(1);
    await expectInvitationNotices(invite.body.id, worker.id, 'INVITATION_ACCEPTED');
    await worker.browser.get('/api/v1/contracts/' + contractId).expect(200);
    await client.browser.get('/api/v1/contracts/' + contractId).expect(200);
    expect((await client.browser.get(list)).body).toContainEqual(
      expect.objectContaining({ id: invite.body.id, status: 'ACCEPTED', contractId }),
    );
  });
});
