/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 회원 가입부터 정산과 후기 또는 전액 환불까지 API, 가상 결제사와 임시 DB에 남은 결과를 대조한다.
 */

import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { prepareProfile } from './complete-profile.js';
import { testOwner } from './test-owner.js';
import { tradeDatabaseUrl } from './trade-database.js';
import { createTradeGateway } from './trade-gateway.js';

vi.mock('dotenv/config', () => ({}));

const api = '/api/v1';
const origin = 'http://localhost:3000';
const refundReason = { reason: '테스트 거래 범위 변경으로 전액 환불' };
const feedback = { rating: 5, tags: ['품질'], comment: '예약 확인 화면과 검색이 정확합니다.' };
const reply = { rating: 4, tags: ['신속한 피드백'], comment: '요청 사항을 바로 확인해 주셨습니다.' };
type Actor = { id: string; http: ReturnType<typeof request.agent> };

describe.runIf(
  process.env.WORKBRIDGE_INTEGRATION === '1' && process.env.WORKBRIDGE_TRADE_DIR !== undefined,
)('가상 결제사와 PostgreSQL 거래', () => {
  const gateway = createTradeGateway();
  let app: typeof import('../src/app.js').app;
  let prisma: typeof import('../src/lib/prisma.js').prisma;
  let db: ReturnType<typeof testOwner>;
  let client: Actor;
  let worker: Actor;
  let operator: Actor;

  /** 이름과 활동을 정해 가입하고 회원별 쿠키와 사용자 ID를 이후 거래 요청에 사용한다. */
  async function register(name: string, role: 'CLIENT' | 'FREELANCER'): Promise<Actor> {
    const http = request.agent(app).set('Origin', origin);
    const account = { email: randomUUID() + '@workbridge.test', password: randomUUID() };
    const created = await http
      .post('/api/auth/sign-up/email')
      .send({ name, ...account })
      .expect(200);
    const id = created.body.user.id;
    expect((await prepareProfile(http, role)).status).toBe(201);
    await http.post('/api/auth/sign-out').send({}).expect(200);
    await http.get(api + '/me').expect(401);
    await http.post('/api/auth/sign-in/email').send(account).expect(200);
    expect((await http.get(api + '/me').expect(200)).body).toMatchObject({ id, profile: { role } });
    return { id, http };
  }

  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', tradeDatabaseUrl('app'));
    tradeDatabaseUrl('owner');
    vi.stubEnv('TOSS_CLIENT_KEY', 'test_ck_trade_local');
    vi.stubEnv('TOSS_SECRET_KEY', 'test_sk_trade_local');
    vi.stubGlobal('fetch', gateway.fetch);
    ({ app } = await import('../src/app.js'));
    ({ prisma } = await import('../src/lib/prisma.js'));
    db = testOwner();
    const identity = await prisma.$queryRaw`SELECT current_database() AS name, current_user AS role,
      rolsuper, rolbypassrls FROM pg_roles WHERE rolname=current_user`;
    expect(identity).toEqual([
      { name: 'workbridge_test', role: 'workbridge_app', rolsuper: false, rolbypassrls: false },
    ]);
    client = await register('의뢰테스터', 'CLIENT');
    worker = await register('개발테스터', 'FREELANCER');
    operator = await register('환불담당자', 'CLIENT');
  }, 30_000);

  afterEach(() => {
    vi.stubGlobal('fetch', gateway.fetch);
    expect(gateway.unexpected).toEqual([]);
  });
  afterAll(async () => {
    await Promise.all([prisma?.$disconnect(), db?.$disconnect()]);
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  /** 입력한 제목과 금액으로 등록과 지원, 선정과 합의, 양측 서명을 마친 계약의 ID와 경로를 반환한다. */
  async function contract(title: string, amount: number) {
    const duration = 7;
    const draft = await client.http
      .post(api + '/projects')
      .send({
        title: '[테스트] ' + title,
        description: '예약과 주문 내역 페이지를 개발합니다.',
        category: '개발',
        skills: ['React'],
        budget: amount,
        duration,
        deadline: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      })
      .expect(201);
    const project = api + '/projects/' + draft.body.id;
    await client.http.post(project + '/publish').expect(200);
    const application = await worker.http
      .post(project + '/applications')
      .send({ amount, duration, message: '예약 화면을 개발하고 동작을 확인하겠습니다.' })
      .expect(201);
    const accepted = await client.http
      .post(api + '/applications/' + application.body.id + '/accept')
      .expect(200);
    const id: string = accepted.body.contractId;
    const path = api + '/contracts/' + id;
    await operator.http.get(path).expect(404);
    const proposal = await client.http
      .post(path + '/offers')
      .send({ amount, duration, version: 0, scope: title })
      .expect(201);
    await worker.http.post(api + '/offers/' + proposal.body.id + '/accept').expect(200);
    const sign = path + '/signatures';
    await client.http.post(sign).send({ name: '의뢰테스터', version: 1, consent: true }).expect(200);
    await client.http.post(path + '/orders').expect(409);
    await worker.http.post(sign).send({ name: '개발테스터', version: 1, consent: true }).expect(200);
    const signed = await db.contract.findUniqueOrThrow({
      where: { id },
      include: { signatures: true, application: true },
    });
    expect(signed).toMatchObject({ amount, status: 'SIGNED', application: { status: 'ACCEPTED' } });
    expect(signed.signatures.map((s) => s.signerId).sort()).toEqual([client.id, worker.id].sort());
    return { id, path };
  }

  /** 가상 결제사에 주문을 등록한 후 변조, 중복 승인과 잘못된 웹훅을 보내 보관 상태가 일관되는지 확인한다. */
  async function checkout(title: string, amount: number) {
    const { id, path } = await contract(title, amount);
    const order = await client.http.post(path + '/orders').expect(200);
    expect(order.body).toMatchObject({ provider: 'TOSS', status: 'READY', amount });
    const orderId: string = order.body.orderId;
    const paymentKey = gateway.register(orderId, amount);
    /** 해당 주문의 외부 요청만 시간순으로 뽑아 중복 승인이나 불필요한 취소가 있었는지 검사한다. */
    const calls = () => gateway.calls.filter((c) => c.orderId === orderId).map((c) => c.action);
    const input = { orderId, amount, paymentKey };
    const confirm = api + '/payments/confirm';
    // 금액을 1원 올리거나 다른 계정으로 승인해 본다. 두 요청 모두 결제사에 도착하기 전에 차단되어야 한다.
    await client.http
      .post(confirm)
      .send({ ...input, amount: amount + 1 })
      .expect(400);
    await operator.http.post(confirm).send(input).expect(404);
    expect(calls()).toEqual([]);
    for (let n = 0; n < 2; n++) {
      const result = await client.http.post(confirm).send(input).expect(200);
      expect(result.body).toMatchObject({ orderId, amount, status: 'HELD' });
      expect(result.body).not.toHaveProperty('paymentKey');
    }
    expect(calls()).toEqual(['confirm']);

    /** 주문 상태와 결제 키를 지정한 알림을 보내 중복되거나 잘못된 통지만으로 원장이 변경되지 않는지 검사한다. */
    const webhook = (status: string, key = paymentKey) =>
      request(app)
        .post(api + '/webhooks/toss')
        .send({
          eventType: 'PAYMENT_STATUS_CHANGED',
          data: { orderId, paymentKey: key, status, totalAmount: amount },
        })
        .expect(200, { received: true });
    await webhook('DONE', randomUUID());
    expect(calls()).toEqual(['confirm']);
    // 중복 통지와 거짓 취소 통지는 모두 재조회만 유발한다. 가상 결제사의 실제 주문은 여전히 승인 상태다.
    await Promise.all([webhook('DONE'), webhook('DONE')]);
    await webhook('CANCELED');
    expect(calls()).toEqual(['confirm', 'lookup', 'lookup', 'lookup']);
    const payment = await db.payment.findUniqueOrThrow({
      where: { orderId },
      include: { events: true, refunds: true },
    });
    expect(payment).toMatchObject({
      contractId: id,
      amount,
      status: 'HELD',
      refunds: [],
      events: [{ result: 'DONE' }],
    });
    expect(
      await db.notification.count({ where: { type: 'PAYMENT_HELD', link: '/contracts/' + id } }),
    ).toBe(2);
    return {
      id,
      path,
      webhook,
      calls,
      refundUrl: api + '/payments/' + orderId + '/refunds',
      paymentId: payment.id,
    };
  }

  /** 계약 금액과 환불 여부를 기준으로 각 사용자가 조회한 수익과 지출 내역이 일치하는지 확인한다. */
  async function checkLedgers(contractId: string, amount: number, refunded: boolean) {
    const spent = refunded ? 0 : amount;
    const expected = {
      approvedAmount: amount,
      heldAmount: 0,
      refundedAmount: refunded ? amount : 0,
      spentAmount: spent,
      grossAmount: spent,
      feeAmount: spent / 10,
      netAmount: spent * 0.9,
    };
    for (const [actor, resource] of [
      [client, 'payments'],
      [worker, 'earnings'],
    ] as const) {
      const { body } = await actor.http
        .get(api + '/me/' + resource)
        .query({ contractId })
        .expect(200);
      expect(body.summary).toEqual(expected);
      expect(body.items).toMatchObject([
        { contractId, status: refunded ? 'REFUNDED' : 'RELEASED', mismatch: false },
      ]);
    }
  }

  it('한 연결의 여러 관계 조회 결과가 섞이지 않고 오류 시 변경을 롤백한다', async () => {
    const where = { id: client.id };
    const rollback = new Error('관계 조회 후 롤백');
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.user.update({ where, data: { name: '롤백테스터' } });
        const user = await tx.user.findUniqueOrThrow({
          where,
          select: {
            name: true,
            profile: { select: { role: true } },
            accounts: { select: { providerId: true, userId: true } },
            sessions: { select: { userId: true } },
          },
        });
        expect(user).toEqual({
          name: '롤백테스터',
          profile: { role: 'CLIENT' },
          accounts: [{ providerId: 'credential', userId: client.id }],
          sessions: [{ userId: client.id }],
        });
        // 같은 트랜잭션 안에서 방금 바꾼 이름까지 확인한 후 일부러 오류를 낸다. 밖에서 다시 읽으면 원래 이름이어야 한다.
        throw rollback;
      }),
    ).rejects.toBe(rollback);
    expect(await prisma.user.findUniqueOrThrow({ where, select: { name: true } })).toEqual({
      name: '의뢰테스터',
    });
  });

  it('회원가입 → 공고·지원 → 계약·서명 → 1,000원 승인·Webhook → 납품·검수 → 900원 정산·상호 후기', async () => {
    const { id, path, refundUrl, webhook, calls } = await checkout('주문 내역 개발', 1000);
    await client.http
      .post(path + '/reviews')
      .send(feedback)
      .expect(409);
    await worker.http
      .post(path + '/deliveries')
      .send({ message: '주문 내역과 검색 화면을 첨부합니다.' })
      .expect(201);
    /** 같은 납품 버전을 동시에 승인해도 한 번만 정산되는지 확인할 요청을 만든다. */
    const approve = () =>
      client.http
        .post(path + '/complete')
        .send({ version: 1 })
        .expect(200);
    await Promise.all([approve(), approve()]);
    await client.http.post(refundUrl).send(refundReason).expect(409);
    await webhook('DONE');
    expect(calls().filter((action) => action === 'cancel')).toHaveLength(0);
    for (const [author, review] of [
      [client, feedback],
      [worker, reply],
    ] as const) {
      await author.http
        .post(path + '/reviews')
        .send(review)
        .expect(201);
      await author.http
        .post(path + '/reviews')
        .send(review)
        .expect(409);
    }
    const saved = await db.contract.findUniqueOrThrow({
      where: { id },
      include: {
        settlement: true,
        reviews: true,
        project: true,
        payments: { include: { refunds: true, events: true } },
      },
    });
    expect(saved).toMatchObject({
      status: 'COMPLETED',
      project: { status: 'COMPLETED' },
      settlement: { amount: 1000, feeRate: 10, feeAmount: 100, netAmount: 900 },
      payments: [{ status: 'RELEASED', refunds: [], events: [{ result: 'DONE' }] }],
    });
    expect(saved.reviews).toHaveLength(2);
    expect(saved.reviews).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ ...feedback, authorId: client.id, targetId: worker.id }),
        expect.objectContaining({ ...reply, authorId: worker.id, targetId: client.id }),
      ]),
    );
    for (const [profile, rating] of [
      ['clients/' + client.id, 4],
      ['freelancers/' + worker.id, 5],
    ] as const) {
      const { body } = await request(app)
        .get(api + '/' + profile)
        .expect(200);
      expect(body).toMatchObject({ reviewCount: 1, averageRating: rating });
    }
    await checkLedgers(id, 1000, false);
  }, 30_000);

  it.each([
    { title: '전액 환불', amount: 2000, lost: false },
    { title: '취소 응답과 조회 유실 후 Webhook 복구', amount: 3000, lost: true },
  ])(
    '$title · $amount 원, 중복 환불·정산·후기 차단',
    async ({ title, amount, lost }) => {
      const { id, path, paymentId, refundUrl, webhook, calls } = await checkout(title, amount);
      await worker.http
        .post(path + '/deliveries')
        .send({ message: '검수 요청드립니다.' })
        .expect(201);
      await worker.http.post(refundUrl).send(refundReason).expect(404);
      /** 의뢰인 세션으로 환불 사유를 제출하고 요청이 접수됐는지 확인한다. */
      const requestRefund = () => client.http.post(refundUrl).send(refundReason).expect(201);
      await Promise.all([requestRefund(), requestRefund()]);
      await client.http.post(path + '/complete').expect(409);
      const [refund] = await db.refund.findMany({ where: { paymentId } });
      expect(refund).toMatchObject({ status: 'REQUESTED', requestedBy: client.id, amount });
      const processUrl = api + '/admin/refunds/' + refund.id + '/process';
      await client.http.post(processUrl).send({}).expect(403);
      await operator.http.post(processUrl).send({}).expect(403);
      const where = { userId_permission: { userId: operator.id, permission: 'REFUNDS' as const } };
      await db.adminGrant.upsert({
        where,
        create: where.userId_permission,
        update: { revokedAt: null },
      });
      try {
        if (lost) {
          // 가상 결제사에서 취소는 완료됐지만 응답과 직후 조회가 유실되는 경우.
          vi.stubGlobal('fetch', async (...args: Parameters<typeof fetch>) => {
            // 가상 결제사에 요청을 먼저 전달해 취소는 반영하고, 앱이 결과를 받기 직전에만 통신 오류를 발생시킨다.
            await gateway.fetch(...args);
            throw Error('모의 통신 중단');
          });
        }
        const decision = await operator.http.post(processUrl).send({}).expect(200);
        expect(decision.body.status).toBe(lost ? 'PROCESSING' : 'REFUNDED');
        if (lost) {
          expect(await db.payment.findUnique({ where: { id: paymentId } })).toMatchObject({
            status: 'REFUND_PENDING',
            checkReason: 'CANCEL_UNKNOWN',
          });
          await client.http.post(path + '/complete').expect(409);
        }
        vi.stubGlobal('fetch', gateway.fetch);
        // 취소 통지 재전송과 뒤늦은 승인 이벤트가 와도 PG 잔액을 대조한다.
        const before = calls().length;
        await webhook('CANCELED');
        await webhook('CANCELED');
        await webhook('DONE');
        expect(calls().slice(before)).toEqual(['lookup', 'lookup', 'lookup']);
        await operator.http.post(processUrl).send({}).expect(409);
      } finally {
        await db.adminGrant.update({ where, data: { revokedAt: new Date() } });
      }
      expect(calls().filter((action) => action === 'cancel')).toHaveLength(1);
      await operator.http.post(processUrl).send({}).expect(403);
      await client.http.post(path + '/complete').expect(409);
      await worker.http
        .post(path + '/reviews')
        .send(reply)
        .expect(409);
      await client.http
        .post(path + '/reviews')
        .send(feedback)
        .expect(409);
      const saved = await db.payment.findUniqueOrThrow({
        where: { id: paymentId },
        include: {
          contract: { include: { settlement: true, reviews: true, project: true } },
          refunds: true,
          events: true,
        },
      });
      expect(saved).toMatchObject({
        status: 'REFUNDED',
        checkReason: null,
        retryAt: null,
        contract: { status: 'REFUNDED', project: { status: 'REFUNDED' }, settlement: null, reviews: [] },
        refunds: [{ id: refund.id, status: 'REFUNDED', amount, processedAt: expect.any(Date) }],
      });
      expect(saved.events.map((e) => e.result).sort()).toEqual(['DONE', 'REFUNDED']);
      expect(await db.auditEntry.findMany({ where: { targetId: refund.id } })).toMatchObject([
        { actorId: operator.id, action: 'REFUND:PROCESS', ...refundReason },
      ]);
      expect(
        await db.notification.count({ where: { type: 'REFUND_REFUNDED', link: '/contracts/' + id } }),
      ).toBe(2);
      await checkLedgers(id, amount, true);
    },
    30_000,
  );
});
