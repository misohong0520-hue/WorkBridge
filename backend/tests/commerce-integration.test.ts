/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * Codex 응답을 모의 처리해 견적과 초안 버전을 확인하고, 계약부터 결제·납품·환불·평가까지 여러 계정의 요청과 DB 결과를 대조한다.
 */

import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { analyzeDraft } from '../src/integrations/ai/ai.client.js';
import { prepareProfile } from './complete-profile.js';
import { testOwner } from './test-owner.js';
import { tradeDatabaseUrl } from './trade-database.js';

type Agent = ReturnType<typeof request.agent>;
// 이 파일에서만 Codex 응답을 대신한다. 작업 검증, 합계 계산과 저장에는 실제 견적 서비스와 일회용 DB를 쓴다.
vi.mock('../src/integrations/ai/ai.client.js', () => ({ analyzeDraft: vi.fn() }));
const work = [{ name: '예약', quantity: 2, unit: '지점' }];
const reservation = {
  name: '예약',
  unit: '지점' as const,
  description: '지점별 예약 관리',
  quantity: 2,
  unitPrice: 400_000,
  reason: '지점별 예약 기능 연동',
};
const api = '/api/v1';
const project = {
  title: '예약 사이트 구축',
  description: '회원 가입과 로그인 연동',
  category: '웹',
  duration: 25,
  deadline: new Date(Date.now() + 86_400_000).toISOString(),
  budget: 420_000,
  skills: ['React'],
};
const offer = { amount: 350_000, duration: 20, scope: '로그인과 OAuth 기능 개발', version: 0 };

describe.runIf(process.env.WORKBRIDGE_INTEGRATION === '1')('계약과 테스트 결제 전체 흐름', () => {
  let app: typeof import('../src/app.js').app;
  let db: typeof import('../src/lib/prisma.js').prisma;
  let env: typeof import('../src/config/env.js').env;
  const tossFetch = vi.fn<typeof fetch>().mockRejectedValue(new Error('예상하지 않은 외부 요청입니다.'));
  let client: Agent;
  let worker: Agent;
  let outsider: Agent;
  const ids: string[] = [];

  /** 역할별 회원을 가입시키고 다음 요청에서 같은 쿠키를 쓸 수 있도록 세션을 준비한다. */
  async function register(role: 'CLIENT' | 'FREELANCER') {
    const actor = request.agent(app).set('Origin', 'http://localhost:3000');
    const credentials = { email: randomUUID() + '@example.com', password: randomUUID(), name: role };
    const signup = await actor.post('/api/auth/sign-up/email').send(credentials).expect(200);
    ids.push(signup.body.user.id);
    const profile = await prepareProfile(actor, role);
    expect(profile.status).toBeGreaterThanOrEqual(200);
    expect(profile.status).toBeLessThan(300);
    return actor;
  }

  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', tradeDatabaseUrl('app'));
    vi.stubEnv('BETTER_AUTH_SECRET', randomUUID() + randomUUID());
    vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:4000');
    vi.stubEnv('FRONTEND_ORIGIN', 'http://localhost:3000');
    // 토스 클라이언트까지 실제 코드를 거치되 개발 환경의 키와 외부 결제망은 사용하지 않는다.
    vi.stubGlobal('fetch', tossFetch);
    vi.stubEnv('TOSS_CLIENT_KEY', '');
    vi.stubEnv('TOSS_SECRET_KEY', '');
    vi.stubEnv('AI_PROVIDER', 'disabled');
    vi.stubEnv('ALLOW_MOCK_PAYMENTS', 'true');
    // 각 모듈이 처음 읽는 설정을 고정한 뒤 앱을 불러온다. 소유자 계정은 요청 결과를 DB에서 직접 확인할 때 쓴다.
    ({ app } = await import('../src/app.js'));
    ({ env } = await import('../src/config/env.js'));
    db = testOwner();
    client = await register('CLIENT');
    worker = await register('FREELANCER');
    outsider = await register('CLIENT');
  }, 30_000);

  /** 토스 요청 코드가 실행되도록 테스트 설정과 가짜 통신 함수를 연결한다. */
  function enableToss() {
    env.TOSS_CLIENT_KEY = 'test_ck_dummy';
    env.TOSS_SECRET_KEY = 'test_sk_dummy';
  }

  // 개별 검사에서 사용한 견적 응답과 토스 설정, 권한을 되돌린다. 준비하지 않은 네트워크 요청은 즉시 실패시킨다.
  afterEach(async () => {
    vi.mocked(analyzeDraft).mockReset();
    env.TOSS_CLIENT_KEY = undefined;
    env.TOSS_SECRET_KEY = undefined;
    if (ids.length) await db.adminGrant.deleteMany({ where: { userId: { in: ids } } });
    tossFetch.mockReset().mockRejectedValue(new Error('예상하지 않은 외부 요청입니다.'));
  });

  afterAll(async () => {
    try {
      if (!ids.length) return;
      const projects = { ownerId: { in: ids } };
      // 이번에 만든 회원의 공고만 찾아 정산·결제 등 참조하는 행부터 지운다. 중간에 실패하면 전체 삭제를 취소한다.
      await db.$transaction(async (tx) => {
        const where = { contract: { project: projects } };
        await tx.auditEntry.deleteMany({ where: { actorId: { in: ids } } });
        await tx.settlement.deleteMany({ where });
        await tx.payment.deleteMany({ where });
        await tx.signature.deleteMany({ where });
        await tx.offer.deleteMany({ where });
        await tx.delivery.deleteMany({ where });
        await tx.review.deleteMany({ where });
        await tx.contract.deleteMany({ where: { project: projects } });
        await tx.application.deleteMany({ where: { project: projects } });
        await tx.project.deleteMany({ where: projects });
        await tx.user.deleteMany({ where: { id: { in: ids } } });
      });
    } finally {
      await db?.$disconnect();
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  /** 의뢰인의 초안을 저장하고 분석과 게시 요청에 사용할 공고 ID와 버전을 반환한다. */
  async function createDraft() {
    const draft = await client
      .post(api + '/projects')
      .send(project)
      .expect(201);
    return { id: draft.body.id as string, version: draft.body.version as number };
  }

  // 초안에 없는 기능은 분석 전에, 요청과 수량이 다른 응답은 저장 전에 거부해야 한다.
  it('다른 회원이나 잘못된 버전·기능의 견적을 막고 분석 수량이 다르면 저장하지 않는다', async () => {
    const { id, version } = await createDraft();
    const path = api + '/projects/' + id + '/estimates';
    await outsider.post(path).send({ version, work }).expect(404);
    await client
      .post(path)
      .send({ version: version + 1, work })
      .expect(409);
    await client
      .post(path)
      .send({ version, work: [{ name: '결제', quantity: 1, unit: '건' }] })
      .expect(422);
    expect(analyzeDraft).not.toHaveBeenCalled();
    vi.mocked(analyzeDraft).mockResolvedValueOnce({
      source: 'CODEX',
      items: [{ ...reservation, quantity: 1 }],
    });
    await client.post(path).send({ version, work }).expect(502);
    expect(analyzeDraft).toHaveBeenCalledOnce();
    expect(await db.estimate.count({ where: { projectId: id } })).toBe(0);
  });

  // 첫 활동은 소유권을 대신하지 않는다. 다른 회원, 다른 공고, 삭제된 초안으로 이력을 읽지 못하게 한다.
  it('첫 활동이 프리랜서여도 본인 초안만 조회하고 생략한 범위와 결과를 대조한다', async () => {
    const draft = await worker
      .post(api + '/projects')
      .send({ ...project, title: '예약 기능', description: '50개 지점에 예약 기능이 필요합니다.' })
      .expect(201);
    const { id, version } = draft.body;
    const path = api + '/projects/' + id + '/estimates';
    await outsider.get(path).expect(404);
    const price = { ...reservation, quantity: 50 };
    vi.mocked(analyzeDraft).mockResolvedValueOnce({
      source: 'CODEX',
      items: [{ ...price, name: '검색' }],
    });
    await worker.post(path).send({ version }).expect(502);
    expect(await db.estimate.count({ where: { projectId: id } })).toBe(0);
    vi.mocked(analyzeDraft).mockResolvedValue({ source: 'CODEX', items: [price] });
    const created = await worker.post(path).send({ version }).expect(201);
    expect(analyzeDraft).toHaveBeenCalledWith(expect.objectContaining({ version }), [
      { name: '예약', quantity: 50, unit: '지점' },
    ]);
    const reused = await worker.post(path).send({ version }).expect(200);
    expect(reused.body.id).toBe(created.body.id);
    const detail = api + '/estimates/' + created.body.id;
    const history = await worker.get(path).expect('Cache-Control', 'private, no-store').expect(200);
    expect(history.body.estimates).toHaveLength(1);
    expect(history.body.estimates[0]).not.toHaveProperty('items');
    await client.get(detail).expect(404);
    await worker.get(detail).expect(200);
    const other = await worker
      .post(api + '/projects')
      .send(project)
      .expect(201);
    await worker
      .get(api + '/projects/' + other.body.id + '/estimates')
      .query({ cursor: created.body.id })
      .expect(404);
    await worker.post(detail + '/apply').expect(200);
    await worker.post(detail + '/apply').expect(409);
    expect((await worker.get(detail)).body.appliedAt).toBeTruthy();
    // 과거 자료에 설명과 단위가 없어도 조회하고, 페이지 경계에 중복이 없도록 확인한다.
    await db.estimate.createMany({
      data: Array.from({ length: 10 }, () => ({
        projectId: id,
        projectVersion: version,
        source: 'CODEX',
        total: 20000,
        items: [{ name: '예약', quantity: 1, unitPrice: 20000, reason: '이전 견적' }],
      })),
    });
    const first = await worker.get(path).expect(200);
    expect(first.body.estimates).toHaveLength(10);
    const second = await worker.get(path).query({ cursor: first.body.nextCursor }).expect(200);
    expect(second.body.estimates).toHaveLength(1);
    expect(second.body.nextCursor).toBeNull();
    expect(new Set([...first.body.estimates, ...second.body.estimates].map((row) => row.id)).size).toBe(
      11,
    );
    await worker.get(api + '/estimates/' + first.body.estimates[0].id).expect(200);
    await worker.delete(api + '/projects/' + id).expect(200);
    await worker.get(path).expect(404);
    await worker.get(detail).expect(404);
  });

  // 만료한 결과와 같은 응답이 동시에 도착해도 새 이력과 예산 반영은 각각 한 번만 허용한다.
  it('24시간이 지난 견적은 재사용하지 않고 동시 생성과 반영의 중복을 막는다', async () => {
    const actor = await register('CLIENT');
    const draft = await actor
      .post(api + '/projects')
      .send(project)
      .expect(201);
    const { id, version } = draft.body;
    const expired = await db.estimate.create({
      data: {
        projectId: id,
        projectVersion: version,
        source: 'CODEX',
        total: 800_000,
        items: [reservation],
        createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
      },
    });
    vi.mocked(analyzeDraft).mockResolvedValue({ source: 'CODEX', items: [reservation] });
    const path = api + '/projects/' + id + '/estimates';
    const results = await Promise.all([
      actor.post(path).send({ version, work }),
      actor.post(path).send({ version, work }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 201]);
    const estimateId = results[0].body.id;
    expect(estimateId).not.toBe(expired.id);
    expect(results[1].body.id).toBe(estimateId);
    expect(await db.estimate.count({ where: { projectId: id } })).toBe(2);
    const apply = api + '/estimates/' + estimateId + '/apply';
    const applied = await Promise.all([actor.post(apply), actor.post(apply)]);
    expect(applied.map((result) => result.status).sort()).toEqual([200, 409]);
    expect(await db.project.findUniqueOrThrow({ where: { id } })).toMatchObject({
      budget: 800_000,
      version: version + 1,
    });
  });

  // 요약 금액만으로 잘못된 예산이 반영되지 않도록 상세 화면과 직접 요청을 함께 확인한다.
  it('저장 항목이 비었거나 합계가 다르면 예산과 반영 시각을 그대로 둔다', async () => {
    const { id, version } = await createDraft();
    for (const items of [[], [reservation]]) {
      const row = await db.estimate.create({
        data: { projectId: id, projectVersion: version, source: 'CODEX', total: 20_000, items },
      });
      const path = api + '/estimates/' + row.id;
      await client.get(path).expect(422);
      await client.post(path + '/apply').expect(422);
      expect((await db.estimate.findUniqueOrThrow({ where: { id: row.id } })).appliedAt).toBeNull();
    }
    expect(await db.project.findUniqueOrThrow({ where: { id } })).toMatchObject({
      budget: project.budget,
      version,
    });
  });

  it('분석을 기다리는 동안 수정한 초안에는 이전 결과를 저장하지 않는다', async () => {
    const draft = await worker
      .post(api + '/projects')
      .send(project)
      .expect(201);
    const { id, version } = draft.body;
    const path = api + '/projects/' + id;
    // 응답을 돌려주기 전에 다른 탭의 수정 요청을 끝내 잠금과 버전 재검사를 함께 확인한다.
    vi.mocked(analyzeDraft).mockImplementationOnce(async () => {
      await worker.patch(path).send({ version, budget: 500000 }).expect(200);
      return { source: 'CODEX', items: [reservation] };
    });
    await worker
      .post(path + '/estimates')
      .send({ version, work })
      .expect(409);
    expect(await db.estimate.count({ where: { projectId: id } })).toBe(0);
    expect((await db.project.findUniqueOrThrow({ where: { id } })).budget).toBe(500000);
  });

  /** 확정한 작업의 단가와 수량으로 합계를 계산하고 같은 버전의 작성자만 한 번 예산에 반영하는지 확인한다. */
  async function applyDraftEstimate(id: string, version: number) {
    // 응답에 틀린 합계를 섞어 서버가 수량과 단가로 직접 계산하는지 확인한다.
    const quote = { source: 'CODEX' as const, items: [reservation], total: 1 };
    vi.mocked(analyzeDraft).mockResolvedValueOnce(quote);
    const estimated = await client
      .post(api + '/projects/' + id + '/estimates')
      .send({ version, work })
      .expect(201);
    expect(analyzeDraft).toHaveBeenCalledWith(expect.objectContaining({ version }), work);
    const saved = {
      projectId: id,
      projectVersion: version,
      source: 'CODEX',
      items: [{ ...reservation, unit: '지점', description: expect.any(String) }],
      total: 800_000,
      appliedAt: null,
    };
    expect(estimated.body).toMatchObject(saved);
    expect(await db.estimate.findUnique({ where: { id: estimated.body.id } })).toMatchObject(saved);
    expect(await db.project.findUnique({ where: { id } })).toMatchObject({
      budget: project.budget,
      version,
    });
    const apply = api + '/estimates/' + estimated.body.id + '/apply';
    await outsider.post(apply).expect(404);
    const applied = await client.post(apply).expect(200);
    expect(applied.body).toMatchObject({ budget: saved.total, version: version + 1 });
    await client.post(apply).expect(409);
  }

  /** 필요하면 견적을 반영하고 공고 게시, 지원, 선정을 거쳐 계약 ID를 돌려준다. */
  async function selectWorker({ withEstimate = false } = {}) {
    const { id, version } = await createDraft();
    const path = api + '/projects/' + id;
    if (withEstimate) await applyDraftEstimate(id, version);
    await client.post(path + '/publish').expect(200);
    const applied = await worker
      .post(path + '/applications')
      .send({ amount: offer.amount, duration: 20, message: '지원합니다.' })
      .expect(201);
    const accepted = await client.post(api + '/applications/' + applied.body.id + '/accept').expect(200);
    return accepted.body.contractId as string;
  }

  it('카드 결제 하한 미만은 제안을 저장하지 않고, 100원부터 수락할 수 있다', async () => {
    const path = api + '/contracts/' + (await selectWorker());
    const invalid = await client
      .post(path + '/offers')
      .send({ ...offer, amount: 99 })
      .expect(400);
    expect(invalid.body.fields).toContain('amount');
    const valid = await client
      .post(path + '/offers')
      .send({ ...offer, amount: 100 })
      .expect(201);
    await worker.post(api + '/offers/' + valid.body.id + '/accept').expect(200);
    const contract = await client.get(path).expect(200);
    expect(contract.body).toMatchObject({ amount: 100, status: 'SIGNING', version: 1 });
    expect(contract.body.offers).toHaveLength(1);
  });

  /** 한쪽만 서명한 상태에서 조건을 바꿔 옛 서명이 거절되는지 보고 두 사람이 새 버전에 서명한다. */
  async function signContract(path: string) {
    await outsider.get(path).expect(404);
    const first = await client
      .post(path + '/offers')
      .send(offer)
      .expect(201);
    const accept = api + '/offers/' + first.body.id + '/accept';
    await client.post(accept).expect(403);
    await worker.post(accept).expect(200);
    const sign = path + '/signatures';
    const signature = { name: '서명자', consent: true, version: 1 };
    await client.post(sign).send(signature).expect(200);
    await client.post(path + '/orders').expect(409);
    const next = await worker
      .post(path + '/offers')
      .send({ ...offer, version: 1 })
      .expect(201);
    await client.post(api + '/offers/' + next.body.id + '/accept').expect(200);
    await worker.post(sign).send(signature).expect(409);
    const updated = { ...signature, version: 2 };
    await Promise.all([client, worker].map((actor) => actor.post(sign).send(updated).expect(200)));
    await worker.post(path + '/orders').expect(403);
  }

  /** 동시 주문에 같은 번호가 발급되는지 확인한 뒤 금액 변조를 거부하고 중복 승인 후에도 한 건만 보관하는지 확인한다. */
  async function pay(path: string) {
    const orders = await Promise.all([1, 2].map(() => client.post(path + '/orders').expect(200)));
    const { orderId, provider, amount } = orders[0].body;
    expect(provider).toBe('MOCK');
    expect(orders[1].body.orderId).toBe(orderId);
    const confirm = api + '/payments/confirm';
    const input = { orderId, amount, paymentKey: 'mock_' + orderId };
    await outsider.post(confirm).send(input).expect(404);
    await client
      .post(confirm)
      .send({ ...input, amount: 1 })
      .expect(400);
    const before = await client.get(api + '/payments/' + orderId).expect(200);
    expect(before.body.status).toBe('READY');
    await Promise.all([1, 2].map(() => client.post(confirm).send(input).expect(200)));
    const after = await client.get(api + '/payments/' + orderId).expect(200);
    expect(after.body.status).toBe('HELD');
    expect(after.body).not.toHaveProperty('paymentKey');
  }

  it('초안 견적 → 재협상 → 양측 서명 → 중복 결제 및 정산 차단 → 상호 후기', async () => {
    const id = await selectWorker({ withEstimate: true });
    const path = api + '/contracts/' + id;
    await signContract(path);
    await pay(path);
    const review = { rating: 5, comment: '원활하게 진행했습니다.' };
    await worker
      .post(path + '/reviews')
      .send(review)
      .expect(409);
    await client.post(path + '/complete').expect(409);
    await worker
      .post(path + '/deliveries')
      .send({ message: '결과물입니다.', url: 'https://example.org/' })
      .expect(201);
    await Promise.all([1, 2].map(() => client.post(path + '/complete').expect(200)));
    await outsider
      .post(path + '/reviews')
      .send(review)
      .expect(404);
    await client
      .post(path + '/reviews')
      .send(review)
      .expect(201);
    await client
      .post(path + '/reviews')
      .send(review)
      .expect(409);
    await worker
      .post(path + '/reviews')
      .send(review)
      .expect(201);
    const result = await client.get(path).expect(200);
    expect(result.body).toMatchObject({
      status: 'COMPLETED',
      settlement: { amount: offer.amount, feeRate: 10, feeAmount: 35000, netAmount: 315000 },
      payments: [{ status: 'RELEASED' }],
    });
    expect(result.body.reviews).toHaveLength(2);
    expect(result.body.signatures).toHaveLength(2);
    expect(await db.settlement.count({ where: { contractId: id } })).toBe(1);
  }, 30_000);

  it('PG 응답을 잃으면 재승인과 새 주문을 막고 조회로만 복구한다', async () => {
    const id = await selectWorker();
    const path = api + '/contracts/' + id;
    await signContract(path);
    enableToss();
    tossFetch
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce(Response.json({ code: 'NOT_FOUND_PAYMENT' }, { status: 404 }));
    const order = await client.post(path + '/orders').expect(200);
    const { orderId, amount } = order.body;
    const pay = { orderId, amount, paymentKey: randomUUID() };
    const confirm = api + '/payments/confirm';
    await client
      .post(confirm)
      .send({ ...pay, amount: amount + 1 })
      .expect(400);
    expect(tossFetch).not.toHaveBeenCalled();
    const pending = await client.post(confirm).send(pay).expect(200);
    expect(pending.body.status).toBe('UNKNOWN');
    await client.post(confirm).send(pay).expect(200);
    expect(tossFetch.mock.calls.map(([, init]) => init?.method)).toEqual(['POST', 'GET']);
    const repeated = await client.post(path + '/orders').expect(200);
    expect(repeated.body).toMatchObject({ orderId, status: 'UNKNOWN' });
    const reconcile = api + '/payments/' + orderId + '/reconcile';
    await outsider.post(reconcile).expect(404);
    const approved = { ...pay, totalAmount: amount, currency: 'KRW', status: 'DONE' };
    tossFetch.mockResolvedValueOnce(Response.json({ ...approved, currency: 'USD' }));
    const mismatch = await client.post(reconcile).expect(200);
    expect(mismatch.body.status).toBe('UNKNOWN');
    tossFetch.mockResolvedValueOnce(Response.json(approved));
    const result = await client.post(reconcile).expect(200);
    expect(result.body.status).toBe('HELD');
    expect(tossFetch.mock.calls.map(([, init]) => init?.method)).toEqual(['POST', 'GET', 'GET', 'GET']);
    expect(await db.payment.count({ where: { contractId: id } })).toBe(1);
    expect(await db.contract.findUnique({ where: { id } })).toMatchObject({ status: 'ACTIVE' });
  }, 30_000);

  it.each([
    [403, 'REJECT_CARD_COMPANY', 404, 'FAILED'],
    [404, 'NOT_FOUND_PAYMENT_SESSION', 404, 'FAILED'],
    [403, 'REJECT_CARD_PAYMENT', 500, 'UNKNOWN'],
    [400, 'ALREADY_PROCESSED_PAYMENT', 404, 'UNKNOWN'],
    [404, 'NOT_FOUND_PAYMENT', 404, 'UNKNOWN'],
  ] as const)('승인 %i %s 이후 조회 %i일 때 상태는 %s', async (http, code, lookupHttp, status) => {
    const id = await selectWorker();
    const path = api + '/contracts/' + id;
    await signContract(path);
    enableToss();
    const orders = path + '/orders';
    const order = await client.post(orders).expect(200);
    const { orderId, amount } = order.body;
    tossFetch
      .mockResolvedValueOnce(Response.json({ code }, { status: http }))
      .mockResolvedValueOnce(Response.json({ code: 'NOT_FOUND_PAYMENT' }, { status: lookupHttp }));
    const result = await client
      .post(api + '/payments/confirm')
      .send({ orderId, amount, paymentKey: randomUUID() })
      .expect(200);
    expect(result.body.status).toBe(status);
    expect(tossFetch.mock.calls.map(([, init]) => init?.method)).toEqual(['POST', 'GET']);
    // 승인 여부가 불확실하면 이미 결제됐을 수 있어 같은 주문을 유지한다. 실패가 확인된 주문만 새로 요청할 수 있다.
    const next = await client.post(orders).expect(200);
    expect(next.body.orderId === orderId).toBe(status === 'UNKNOWN');
    expect(next.body.status).toBe(status === 'UNKNOWN' ? 'UNKNOWN' : 'READY');
    expect(await db.contract.findUnique({ where: { id } })).toMatchObject({ status: 'SIGNED' });
  });

  it('미승인 모의 주문을 토스 주문으로 교체하고 동시 요청에도 한 번만 승인한다', async () => {
    const id = await selectWorker();
    const path = api + '/contracts/' + id;
    await signContract(path);
    const orders = path + '/orders';
    const mock = await client.post(orders).expect(200);
    expect(mock.body.provider).toBe('MOCK');
    env.TOSS_CLIENT_KEY = 'test_ck_dummy';
    await client.post(orders).expect(503);
    enableToss();
    const [first, second] = await Promise.all([1, 2].map(() => client.post(orders).expect(200)));
    const { orderId, amount } = first.body;
    expect(first.body).toMatchObject({ provider: 'TOSS', status: 'READY' });
    expect(second.body).toEqual(first.body);
    expect(orderId).not.toBe(mock.body.orderId);
    const previous = await client.get(api + '/payments/' + mock.body.orderId).expect(200);
    expect(previous.body.status).toBe('EXPIRED');
    expect(tossFetch).not.toHaveBeenCalled();

    const pay = { orderId, amount, paymentKey: randomUUID() };
    tossFetch.mockResolvedValueOnce(
      Response.json({ ...pay, totalAmount: amount, currency: 'KRW', status: 'DONE' }),
    );
    /** 같은 주문의 승인을 동시에 요청해 외부 결제사 호출 횟수를 비교할 수 있게 한다. */
    const confirm = () =>
      client
        .post(api + '/payments/confirm')
        .send(pay)
        .expect(200);
    // 동시에 두 번, 완료 후 다시 한 번 요청해도 결제사로 나가는 승인은 한 번이어야 한다.
    await Promise.all([confirm(), confirm()]);
    const repeated = await confirm();
    expect(repeated.body).toMatchObject({ orderId, amount, provider: 'TOSS', status: 'HELD' });
    expect(repeated.body).not.toHaveProperty('paymentKey');
    expect(tossFetch).toHaveBeenCalledTimes(1);
    const request = new Request(...tossFetch.mock.calls[0]);
    expect(request.url).toBe('https://api.tosspayments.com/v1/payments/confirm');
    expect(request.method).toBe('POST');
    expect(await request.json()).toEqual(pay);
    expect(await db.payment.count({ where: { contractId: id, provider: 'TOSS' } })).toBe(1);
    expect(await db.contract.findUnique({ where: { id } })).toMatchObject({ status: 'ACTIVE' });
  }, 30_000);

  it('만료된 주문은 조회 결과의 주문번호, 원화 금액과 미승인 상태가 맞아야 교체한다', async () => {
    const id = await selectWorker();
    const path = api + '/contracts/' + id;
    await signContract(path);
    enableToss();
    const orders = path + '/orders';
    const order = await client.post(orders).expect(200);
    const { orderId, amount } = order.body;
    await db.payment.update({ where: { orderId }, data: { createdAt: new Date(0) } });
    const expired = {
      orderId,
      paymentKey: randomUUID(),
      totalAmount: amount,
      currency: 'KRW',
      status: 'EXPIRED',
    };
    for (const mismatch of [
      { orderId: 'other-order' },
      { totalAmount: amount + 1 },
      { currency: 'USD' },
      { status: 'DONE' },
    ]) {
      tossFetch.mockResolvedValueOnce(Response.json({ ...expired, ...mismatch }));
      await client.post(orders).expect(409);
    }
    tossFetch.mockResolvedValueOnce(Response.json(expired));
    const replacement = await client.post(orders).expect(200);
    expect(replacement.body.orderId).not.toBe(orderId);
    expect(replacement.body.status).toBe('READY');
    expect(tossFetch.mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true);
  }, 30_000);

  const refundInput = { reason: '테스트 거래 전액 취소 요청' };
  const submission = { message: '화면과 API 작업 결과를 첨부합니다.' };

  /** 서명과 결제가 끝난 거래를 준비한다. 과거 계약 옵션은 수수료가 없는 정산 방식을 재현한다. */
  async function startDelivery(legacy = false) {
    const id = await selectWorker();
    if (legacy) await db.contract.update({ where: { id }, data: { feeRate: 0 } });
    const path = api + '/contracts/' + id;
    await signContract(path);
    await pay(path);
    const payment = await db.payment.findFirstOrThrow({ where: { contractId: id, status: 'HELD' } });
    const refunds = api + '/payments/' + payment.orderId + '/refunds';
    return { path, id, payment, refunds };
  }

  it('진행률과 수정 이유는 당사자만 확인하고 재납품 후에는 최신 버전만 검수한다', async () => {
    const { id, path, refunds, payment } = await startDelivery();
    const progress = path + '/progress';
    const checkpoint = { percent: 70, note: '계정 연동 구현 완료' };
    await client.post(progress).send(checkpoint).expect(403);
    await worker
      .post(progress)
      .send({ ...checkpoint, percent: 101 })
      .expect(400);
    await worker.post(progress).send(checkpoint).expect(201);
    await outsider.get(progress).expect(404);
    expect((await client.get(progress).expect(200)).body).toMatchObject([checkpoint]);

    const deliveries = path + '/deliveries';
    const first = await worker.post(deliveries).send(submission).expect(201);
    expect(first.body.version).toBe(1);
    const revisions = api + '/deliveries/' + first.body.id + '/revisions';
    const revision = { reason: '로그아웃 뒤 이동 경로를 반영해 주세요.' };
    await outsider.post(revisions).send(revision).expect(404);
    await worker.post(revisions).send(revision).expect(403);
    await client.post(revisions).send(revision).expect(201);
    await client.post(revisions).send(revision).expect(409);
    const approve = path + '/complete';
    await client.post(approve).send({ version: 1 }).expect(409);

    const { withActor } = await import('../src/lib/prisma.js');
    expect(await withActor(ids[2], (tx) => tx.progressEntry.count({ where: { contractId: id } }))).toBe(
      0,
    );
    expect(
      await withActor(ids[2], (tx) =>
        tx.revisionRequest.findUnique({ where: { deliveryId: first.body.id } }),
      ),
    ).toBeNull();
    const finished = { percent: 100, note: '로그아웃 처리 보완 완료' };
    await worker.post(progress).send(finished).expect(201);
    await worker.post(deliveries).send(submission).expect(409);
    const second = await worker
      .post(deliveries)
      .send({ ...submission, previousVersion: 1 })
      .expect(201);
    expect(second.body.version).toBe(2);
    await client.post(revisions).send(revision).expect(409);
    await client.post(approve).expect(409);
    await client.post(approve).send({ version: 1 }).expect(409);
    expect(await db.settlement.count({ where: { contractId: id } })).toBe(0);
    await client.post(approve).send({ version: 2 }).expect(200);
    // 완료 후 이전 탭에서 승인해도 기존 결과만 돌려주고 정산은 한 건으로 유지한다.
    const repeated = await client.post(approve).send({ version: 1 }).expect(200);
    expect(repeated.body).toMatchObject({ id, status: 'COMPLETED' });
    expect(await db.settlement.count({ where: { contractId: id } })).toBe(1);
    await client.post(refunds).send(refundInput).expect(409);
    const result = await worker.get(path).expect(200);
    expect(result.body).toMatchObject({
      status: 'COMPLETED',
      progress: [finished, checkpoint],
      deliveries: [
        { version: 2, revision: null },
        { version: 1, revision },
      ],
    });
    const query = { contractId: id, status: 'RELEASED' };
    const spending = await client
      .get(api + '/me/payments')
      .query(query)
      .expect(200);
    expect(spending.body.summary).toMatchObject({
      approvedAmount: offer.amount,
      spentAmount: offer.amount,
      refundedAmount: 0,
      heldAmount: 0,
    });
    expect(spending.body.items).toMatchObject([{ orderId: payment.orderId, status: 'RELEASED' }]);
    expect(spending.text).not.toContain(payment.paymentKey!);
    const earnings = await worker
      .get(api + '/me/earnings')
      .query(query)
      .expect(200);
    expect(earnings.body.summary).toMatchObject({
      grossAmount: offer.amount,
      feeAmount: 35_000,
      netAmount: 315_000,
    });
    const thirdParty = await outsider
      .get(api + '/me/payments')
      .query(query)
      .expect(200);
    expect(thirdParty.body.items).toEqual([]);
    expect(thirdParty.body.summary.spentAmount).toBe(0);
    const old = await worker
      .get(api + '/me/earnings')
      .query({ ...query, from: '2020-01-01', to: '2020-01-31' })
      .expect(200);
    expect(old.body.summary.netAmount).toBe(0);
    expect(old.body.items).toEqual([]);
  }, 30_000);

  it('과거 무수수료 계약은 검수와 수익 조회 모두 원금 전액을 유지한다', async () => {
    const { id, path } = await startDelivery(true);
    await worker
      .post(path + '/deliveries')
      .send(submission)
      .expect(201);
    await client.post(path + '/complete').expect(200);
    expect((await worker.get(path).expect(200)).body.settlement).toMatchObject({
      amount: offer.amount,
      feeAmount: 0,
      feeRate: 0,
      netAmount: offer.amount,
    });
    // 수수료 도입 전에는 순지급액이 별도 열로 저장되지 않았다.
    await db.settlement.update({ where: { contractId: id }, data: { netAmount: null } });
    expect((await worker.get(path).expect(200)).body.settlement.netAmount).toBe(offer.amount);
    const legacy = await worker
      .get(api + '/me/earnings')
      .query({ contractId: id })
      .expect(200);
    expect(legacy.body.summary).toMatchObject({
      grossAmount: offer.amount,
      feeAmount: 0,
      netAmount: offer.amount,
    });
    expect((await db.settlement.findUniqueOrThrow({ where: { contractId: id } })).netAmount).toBeNull();
  }, 30_000);

  it('검수와 환불 요청이 동시에 들어오면 한 경로에서만 대금을 처리한다', async () => {
    const { id, path, payment, refunds } = await startDelivery();
    await worker
      .post(path + '/deliveries')
      .send(submission)
      .expect(201);
    // 검수 완료와 환불은 서로 양립할 수 없다. 먼저 성공한 요청에 따라 다른 쪽은 충돌(409)로 끝나야 한다.
    const [approved, requested] = await Promise.all([
      client.post(path + '/complete').send({ version: 1 }),
      client.post(refunds).send(refundInput),
    ]);
    const settled = approved.status === 200;
    expect([approved.status, requested.status]).toEqual(settled ? [200, 409] : [409, 201]);
    const stored = await db.payment.findUniqueOrThrow({
      where: { id: payment.id },
      include: { refunds: true, settlement: true },
    });
    expect(stored.status).toBe(settled ? 'RELEASED' : 'REFUND_PENDING');
    expect(stored.refunds).toHaveLength(settled ? 0 : 1);
    expect(stored.settlement?.contractId).toBe(settled ? id : undefined);
  }, 30_000);

  it('중복 환불은 한 건으로 제한하고 정산·본인 처리·권한 회수 후 재처리를 차단한다', async () => {
    const { id, path, refunds, payment } = await startDelivery();
    await worker
      .post(path + '/deliveries')
      .send(submission)
      .expect(201);
    await worker.post(refunds).send(refundInput).expect(404);
    await outsider.post(refunds).send(refundInput).expect(404);
    await Promise.all([1, 2].map(() => client.post(refunds).send(refundInput).expect(201)));
    await client.post(path + '/complete').expect(409);
    const requested = await db.refund.findMany({ where: { paymentId: payment.id } });
    expect(requested).toMatchObject([
      { status: 'REQUESTED', amount: offer.amount, requestedBy: ids[0] },
    ]);
    const refundId = requested[0].id;
    const processPath = api + '/admin/refunds/' + refundId + '/process';
    const admin = api + '/admin/settlements';
    await outsider.get(admin).expect(403);
    await outsider.post(processPath).send({}).expect(403);
    const { withActor } = await import('../src/lib/prisma.js');
    expect(await withActor(ids[2], (tx) => tx.refund.count({ where: { paymentId: payment.id } }))).toBe(
      0,
    );
    await db.adminGrant.createMany({
      data: [
        { userId: ids[0], permission: 'REFUNDS' },
        { userId: ids[2], permission: 'SETTLEMENTS' },
      ],
    });
    await client.post(processPath).send({}).expect(403);
    const list = await outsider.get(admin).query({ contractId: id }).expect(200);
    expect(list.body.items).toMatchObject([
      {
        orderId: payment.orderId,
        status: 'REFUND_PENDING',
        refund: { id: refundId, status: 'REQUESTED' },
      },
    ]);
    expect(list.text).not.toContain(payment.paymentKey!);
    await outsider.post(processPath).send({}).expect(403);
    await db.adminGrant.create({ data: { userId: ids[2], permission: 'REFUNDS' } });
    await outsider.post(processPath).send({}).expect(200);
    await outsider.post(processPath).send({}).expect(409);
    expect(await db.auditEntry.findMany({ where: { targetId: refundId } })).toMatchObject([
      { actorId: ids[2], action: 'REFUND:PROCESS', reason: refundInput.reason },
    ]);
    await db.adminGrant.updateMany({ where: { userId: ids[2] }, data: { revokedAt: new Date() } });
    await outsider.get(admin).expect(403);
    await outsider.post(processPath).send({}).expect(403);
    await client.post(path + '/complete').expect(409);
    const refund = await client
      .get(api + '/me/payments')
      .query({ contractId: id })
      .expect(200);
    expect(refund.body.summary).toMatchObject({
      approvedAmount: offer.amount,
      refundedAmount: offer.amount,
      spentAmount: 0,
      heldAmount: 0,
    });
    expect(refund.body.items).toMatchObject([
      { status: 'REFUNDED', refund: { status: 'REFUNDED', amount: offer.amount } },
    ]);
    expect(
      await db.contract.findUnique({ where: { id }, include: { project: true, settlement: true } }),
    ).toMatchObject({
      status: 'REFUNDED',
      project: { status: 'REFUNDED' },
      settlement: null,
    });
    expect(tossFetch).not.toHaveBeenCalled();
  }, 30_000);

  /** 토스 승인 응답을 대체해 보관 상태의 주문과 이후 결과 대조에 쓸 승인·취소 자료를 반환한다. */
  async function startTossTransaction() {
    const id = await selectWorker();
    const path = api + '/contracts/' + id;
    await signContract(path);
    enableToss();
    const { orderId, amount } = (await client.post(path + '/orders').expect(200)).body;
    const paymentKey = randomUUID();
    const approved = {
      orderId,
      paymentKey,
      totalAmount: amount,
      currency: 'KRW',
      status: 'DONE',
      balanceAmount: amount,
      lastTransactionKey: randomUUID(),
    };
    tossFetch.mockResolvedValueOnce(Response.json(approved));
    await client
      .post(api + '/payments/confirm')
      .send({ orderId, amount, paymentKey })
      .expect(200);
    const payment = await db.payment.findUniqueOrThrow({ where: { orderId } });
    expect(payment.status).toBe('HELD');
    const cancelled = {
      ...approved,
      status: 'CANCELED',
      balanceAmount: 0,
      lastTransactionKey: randomUUID(),
    };
    return { id, payment, approved, cancelled };
  }

  it('웹훅은 주문 키를 먼저 확인하고 토스 조회와 일치하는 상태만 한 번 반영한다', async () => {
    const { id, payment, approved, cancelled } = await startTossTransaction();
    /** 결제 키를 바꿔 가며 웹훅을 보내 잘못된 통지와 같은 통지의 재전송을 구별한다. */
    const hook = (paymentKey = approved.paymentKey) =>
      request(app)
        .post(api + '/webhooks/toss')
        .send({ eventType: 'PAYMENT_STATUS_CHANGED', data: { ...cancelled, paymentKey } });
    await hook(randomUUID()).expect(200);
    expect(tossFetch).toHaveBeenCalledTimes(1);
    // 통지 본문은 취소라고 해도 결제사 재조회 결과가 승인이라면 대금 보관 상태를 유지해야 한다.
    tossFetch.mockResolvedValueOnce(Response.json(approved));
    await hook().expect(200);
    expect((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe('HELD');
    expect(await db.refund.count({ where: { paymentId: payment.id } })).toBe(0);
    // 재조회 금액을 1원만 바꾼다. 주문과 금액이 맞지 않는 동안에는 환불을 막고 재확인할 대상으로 남겨야 한다.
    tossFetch.mockResolvedValueOnce(Response.json({ ...cancelled, totalAmount: offer.amount + 1 }));
    await hook().expect(502);
    const flagged = await db.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(flagged.checkReason).toBe('PG_MISMATCH');
    expect(flagged.retryAt?.getTime()).toBeGreaterThan(Date.now());
    const issues = await client
      .get(api + '/me/payments')
      .query({ contractId: id, mismatch: '1' })
      .expect(200);
    expect(issues.body.items).toMatchObject([
      { mismatch: true, contractAmount: offer.amount, checkReason: 'PG_MISMATCH' },
    ]);
    expect(issues.text).not.toContain(approved.paymentKey);
    await client
      .post(api + '/payments/' + payment.orderId + '/refunds')
      .send(refundInput)
      .expect(409);
    expect(await db.refund.count({ where: { paymentId: payment.id } })).toBe(0);

    tossFetch
      .mockResolvedValueOnce(Response.json(cancelled))
      .mockResolvedValueOnce(Response.json(cancelled));
    // 같은 취소 통지를 두 번 보내도 환불은 한 건만 기록한다. 알림은 양쪽 당사자에게 하나씩 총 두 건이다.
    await Promise.all([hook().expect(200), hook().expect(200)]);
    expect(tossFetch.mock.calls.slice(1).every(([, init]) => init?.method === 'GET')).toBe(true);
    const stored = await db.payment.findUniqueOrThrow({
      where: { id: payment.id },
      include: { refunds: true, events: true },
    });
    expect(stored.status).toBe('REFUNDED');
    expect(stored.refunds).toMatchObject([{ amount: offer.amount, status: 'REFUNDED' }]);
    expect(stored.events.filter((event) => event.result === 'REFUNDED')).toHaveLength(1);
    const where = { type: 'REFUND_REFUNDED', link: '/contracts/' + id };
    expect(await db.notification.count({ where })).toBe(2);
    const { withActor } = await import('../src/lib/prisma.js');
    expect(
      await withActor(ids[2], (tx) => tx.paymentEvent.count({ where: { paymentId: payment.id } })),
    ).toBe(0);
  }, 30_000);

  it('토스 취소 응답이 유실되면 재처리 시 동일한 멱등키로 복구하고 담당자 재대조 이력을 남긴다', async () => {
    const { payment, approved, cancelled } = await startTossTransaction();
    await client
      .post(api + '/payments/' + payment.orderId + '/refunds')
      .send(refundInput)
      .expect(201);
    const refund = await db.refund.findFirstOrThrow({ where: { paymentId: payment.id } });
    await db.adminGrant.create({ data: { userId: ids[2], permission: 'REFUNDS' } });
    const processPath = api + '/admin/refunds/' + refund.id + '/process';
    // 첫 취소 요청은 시간 초과, 곧바로 이어진 조회는 기존 승인 상태다. 취소 여부가 확정될 때까지 다시 처리할 수 있어야 한다.
    tossFetch.mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce(Response.json(approved));
    await outsider.post(processPath).send({}).expect(200);
    expect((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe(
      'REFUND_PENDING',
    );
    expect((await db.refund.findUniqueOrThrow({ where: { id: refund.id } })).status).toBe('PROCESSING');
    tossFetch.mockResolvedValueOnce(Response.json(cancelled));
    await outsider.post(processPath).send({}).expect(200);
    // 요청별 URL과 헤더를 대조하기 위해 가짜 통신 함수의 호출 인자를 Request로 복원한다.
    const calls = tossFetch.mock.calls.map((args) => new Request(...args));
    // 상태 조회를 빼고 취소 요청만 골라 재시도에서 같은 중복 방지 키를 썼는지 검사한다.
    const attempts = calls.filter((call) => call.url.endsWith('/cancel'));
    expect(attempts.map((call) => call.headers.get('Idempotency-Key'))).toEqual([refund.id, refund.id]);
    expect(await attempts[0].json()).toEqual({ cancelReason: refundInput.reason });
    const reconcile = api + '/admin/settlements/' + payment.orderId + '/reconcile';
    const review = { reason: '환불 내역 재대조' };
    await outsider.post(reconcile).send(review).expect(403);
    await db.adminGrant.create({ data: { userId: ids[2], permission: 'SETTLEMENTS' } });
    tossFetch.mockResolvedValueOnce(Response.json(cancelled));
    await outsider.post(reconcile).send(review).expect(200);
    expect(await db.auditEntry.findMany({ where: { targetId: payment.id } })).toMatchObject([
      { actorId: ids[2], action: 'SETTLEMENT:CHECK', reason: review.reason },
    ]);
    expect(await db.refund.findMany({ where: { paymentId: payment.id } })).toMatchObject([
      { id: refund.id, status: 'REFUNDED' },
    ]);
    expect(await db.payment.findUnique({ where: { id: payment.id } })).toMatchObject({
      status: 'REFUNDED',
    });
  }, 30_000);

  it('취소가 거절되고 원금 전액 보관이 확인되면 보관을 복구하고 재요청 이력을 분리한다', async () => {
    const { payment, approved } = await startTossTransaction();
    const payments = api + '/payments/' + payment.orderId + '/refunds';
    await client.post(payments).send(refundInput).expect(201);
    const refund = await db.refund.findFirstOrThrow({ where: { paymentId: payment.id } });
    await db.adminGrant.create({ data: { userId: ids[2], permission: 'REFUNDS' } });
    tossFetch
      .mockResolvedValueOnce(Response.json({ code: 'NOT_CANCELABLE_AMOUNT' }, { status: 400 }))
      .mockResolvedValueOnce(Response.json(approved));
    await outsider
      .post(api + '/admin/refunds/' + refund.id + '/process')
      .send({})
      .expect(200);
    const failed = await db.refund.findUniqueOrThrow({ where: { id: refund.id } });
    expect(failed.status).toBe('FAILED');
    expect(failed.processedAt).not.toBeNull();
    expect((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe('HELD');
    await client.post(payments).send(refundInput).expect(201);
    const retries = await db.refund.findMany({ where: { paymentId: payment.id } });
    expect(retries.map((r) => r.status).sort()).toEqual(['FAILED', 'REQUESTED']);
    const details = await client
      .get(api + '/me/payments')
      .query({ contractId: payment.contractId })
      .expect(200);
    expect(details.body.summary).toMatchObject({
      approvedAmount: offer.amount,
      refundedAmount: 0,
      heldAmount: offer.amount,
    });
  }, 30_000);
});
