/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 임시 DB에서 예시 회원과 일반 가입자의 권한, 계약서 PDF, 카드 승인과 재시도, 거래 전후의 공개 자료를 확인한다.
 */

import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { prepareProfile } from './complete-profile.js';
import { marketIds, prepareMarketFixture } from './market-fixture.js';
import { localIntegrationUrl, testOwner } from './test-owner.js';
import { createTradeGateway } from './trade-gateway.js';

vi.mock('dotenv/config', () => ({}));

const api = '/api/v1';
const practice = api + '/practice';
const suggested = api + '/me/recommendations';
const bookmarks = api + '/me/bookmarks';
const proposal = {
  kind: 'APPLY',
  targetId: marketIds.practiceProject,
  amount: 1009,
  duration: 1,
  scope: '수강 신청 화면 작업',
};
const application = {
  amount: 3_000_000,
  duration: 24,
  message: '수업 일정과 정원 관리를 구현하겠습니다.',
};

describe.runIf(process.env.WORKBRIDGE_MARKET_API === '1')('공개 마켓과 개인 거래 분리', () => {
  let db: ReturnType<typeof testOwner>;
  let prisma: typeof import('../src/lib/prisma.js').prisma;
  let app: typeof import('../src/app.js').app;
  const gateway = createTradeGateway();
  const password = randomUUID();

  /** 회원마다 쿠키를 따로 관리해 여러 브라우저의 행동을 재현한다. */
  const agent = () => request.agent(app).set('Origin', 'http://localhost:3000');

  // 임시 DB만 허용하고 결제 요청을 가상 결제사로 보낸 뒤 서버와 공고를 준비한다.
  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', localIntegrationUrl());
    vi.stubEnv('TOSS_CLIENT_KEY', 'test_ck_trade_local');
    vi.stubEnv('TOSS_SECRET_KEY', 'test_sk_trade_local');
    vi.stubGlobal('fetch', gateway.fetch);
    await prepareMarketFixture(password);
    db = testOwner();
    ({ prisma } = await import('../src/lib/prisma.js'));
    ({ app } = await import('../src/app.js'));
  });

  // 자료 조회용 연결과 실제 요청용 연결을 모두 닫고 결제사와 환경 설정을 되돌린다.
  afterAll(async () => {
    await Promise.all([db?.$disconnect(), prisma?.$disconnect()]);
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  /** 회원가입만 마친 상태와 기본 프로필까지 등록한 상태를 같은 세션으로 비교한다. */
  async function signup(role?: 'CLIENT' | 'FREELANCER') {
    const session = agent();
    await session
      .post('/api/auth/sign-up/email')
      .send({ name: '가입 실습', email: randomUUID() + '@workbridge.test', password: randomUUID() })
      .expect(200);
    if (role) expect((await prepareProfile(session, role)).status).toBe(201);
    return session;
  }

  /** 서버가 돌려준 순서대로 공고 번호를 모아 추천 대상과 순위를 함께 확인한다. */
  async function recommendedIds(session: ReturnType<typeof agent>): Promise<string[]> {
    const response = await session.get(suggested).expect(200);
    return response.body.map((project: { id: string }) => project.id);
  }

  /** 임시 비밀번호로 예시 회원의 로그인을 확인한 뒤 그 회원의 요청 도구를 반환한다. */
  async function signIn(id: string) {
    const session = agent();
    await session
      .post('/api/auth/sign-in/email')
      .send({ email: id + '@workbridge.test', password })
      .expect(200);
    return session;
  }

  it('공고와 프리랜서의 페이지를 나눠도 같은 항목을 반복하거나 빠뜨리지 않는다', async () => {
    const lists = {
      projects: [marketIds.project, marketIds.practiceProject],
      freelancers: [marketIds.freelancer, marketIds.practiceFreelancer],
    };
    // 자료를 대량으로 넣지 않아도 한 페이지에 한 건씩 요청하면 페이지 사이의 중복과 누락을 확인할 수 있다.
    for (const [path, ids] of Object.entries(lists)) {
      const found: string[] = [];
      for (const page of [1, 2, 3]) {
        const { body } = await agent()
          .get(api + '/' + path)
          .query({ page, pageSize: 1 })
          .expect(200);
        expect(body.total).toBe(ids.length);
        expect(body.items).toHaveLength(page <= ids.length ? 1 : 0);
        if (body.items.length) found.push(body.items[0].id);
      }
      expect(found.sort()).toEqual(ids);
    }
  });

  it('기존 예시 회원과 공고를 일반 가입자의 통계와 구분한다', async () => {
    const { getMetrics } = await import('../src/modules/admin-metrics/metrics.service.js');
    const member = await signup('CLIENT');
    const userId = (await member.get(api + '/me').expect(200)).body.id as string;
    await db.adminGrant.create({ data: { userId, permission: 'METRICS' } });
    const range = { from: '2000-01-01', to: '2099-12-31', status: undefined };
    /** 같은 기간의 전체, 초기 자료, 테스트 통계를 각각 조회해 서로 섞이지 않는지 대조한다. */
    const counts = (scope: 'ALL' | 'SEED' | 'TEST') => getMetrics(userId, { ...range, scope });
    try {
      expect(await counts('SEED')).toMatchObject({ newMembers: 3, postedProjects: 2 });
      expect(await counts('TEST')).toMatchObject({ newMembers: 1, postedProjects: 0 });
      expect(await counts('ALL')).toMatchObject({ newMembers: 4, postedProjects: 2 });
    } finally {
      await db.adminGrant.deleteMany({ where: { userId } });
    }
  });

  it('일반 공고가 없어도 기본 프로필을 등록한 의뢰인은 마켓 추천과 북마크를 이용한다', async () => {
    const member = await signup();
    const save = api + '/bookmarks/' + marketIds.project;
    for (const path of [suggested, bookmarks]) {
      await agent().get(path).expect(401);
      await member.get(path).expect(403);
    }
    await member.put(save).expect(403);
    await member.delete(save).expect(403);
    expect((await prepareProfile(member, 'CLIENT')).status).toBe(201);
    expect((await recommendedIds(member)).sort()).toEqual([
      marketIds.project,
      marketIds.practiceProject,
    ]);
    await member.put(save).expect(200, { isBookmarked: true });
    expect((await member.get(bookmarks).expect(200)).body).toMatchObject([
      { id: marketIds.project, isBookmarked: true },
    ]);
    await member.delete(save).expect(200, { isBookmarked: false });
    await member.get(bookmarks).expect(200, []);
  });

  it('일반 회원에게 두 종류의 공고를 함께 추천하되 실제 지원과 선정은 기존 범위로 제한한다', async () => {
    const owner = await signup('CLIENT');
    const worker = await signup('FREELANCER');
    const demo = await signIn(marketIds.freelancer);
    const draft = await owner
      .post(api + '/projects')
      .send({
        title: '일반 회원의 강의실 관리 화면',
        description: '수업 시간표를 추가해 주세요.',
        category: '개발',
        skills: ['React'],
        budget: application.amount,
        duration: application.duration,
        deadline: new Date(Date.now() + 86_400_000).toISOString(),
      })
      .expect(201);
    const path = api + '/projects/' + draft.body.id;
    await owner.post(path + '/publish').expect(200);
    expect((await agent().get(api + '/freelancers')).body.total).toBe(3);
    expect((await agent().get(api + '/projects')).body.total).toBe(3);
    expect(
      (
        await agent()
          .get(api + '/projects')
          .query({ category: '개발' })
      ).body.total,
    ).toBe(2);

    // 일반 회원은 React 개발 공고 두 건을 디자인 공고보다 먼저 본다. 등록자 본인의 공고는 제외한다.
    const ordinary = await recommendedIds(worker);
    expect(ordinary.slice(0, 2).sort()).toEqual([draft.body.id, marketIds.project].sort());
    expect(ordinary.slice(2)).toEqual([marketIds.practiceProject]);
    expect(await recommendedIds(owner)).not.toContain(draft.body.id);
    expect(await recommendedIds(demo)).toEqual([marketIds.project, marketIds.practiceProject]);
    // 공고 상세의 연관 추천은 여전히 기준 공고와 같은 종류 안에서만 찾는다.
    await agent()
      .get(path + '/related')
      .expect(200, []);
    const demoPath = api + '/projects/' + marketIds.project;
    for (const [session, post] of [
      [demo, path],
      [worker, demoPath],
    ] as const) {
      const result = await session
        .post(post + '/applications')
        .send(application)
        .expect(403);
      expect(result.body.code).toBe('DEMO_ONLY');
    }
    expect(await db.application.count()).toBe(0);

    // 같은 종류의 회원끼리 지원하고 01번 공고만 선정한다. 선정된 공고에는 개인 거래도 시작할 수 없다.
    await worker
      .post(path + '/applications')
      .send(application)
      .expect(201);
    expect(await recommendedIds(worker)).not.toContain(draft.body.id);
    const applied = await demo
      .post(demoPath + '/applications')
      .send(application)
      .expect(201);
    await demo
      .post(demoPath + '/applications')
      .send(application)
      .expect(409);
    const client = await signIn(marketIds.client);
    await client.post(api + '/applications/' + applied.body.id + '/accept').expect(200);
    expect(await recommendedIds(worker)).toEqual([marketIds.practiceProject]);
    expect((await agent().get(api + '/projects')).body.total).toBe(2);
    expect((await agent().get(api + '/projects?status=ALL')).body.total).toBe(3);
    expect(await db.contract.count({ where: { status: 'NEGOTIATING' } })).toBe(1);
    expect(await db.application.count()).toBe(2);
    await worker
      .post(practice)
      .send({ ...proposal, targetId: marketIds.project })
      .expect(409);
  });
  const signature = { action: 'SIGN', name: '체험회원', version: 0, consent: true };
  const review = { action: 'REVIEW', version: 3, rating: 4, comment: '진행 과정을 잘 안내했습니다.' };

  /** 공개 공고와 프로필, 실제 거래 관련 행과 건수를 모아 개인 거래 진행 전후의 변화를 비교한다. */
  async function publicSnapshot() {
    return {
      projects: await db.project.findMany({ orderBy: { id: 'asc' } }),
      profiles: await db.profile.findMany({ orderBy: { userId: 'asc' } }),
      applications: await db.application.findMany({ orderBy: { id: 'asc' } }),
      contracts: await db.contract.findMany({ orderBy: { id: 'asc' } }),
      payments: await db.payment.count(),
      signatures: await db.signature.count(),
      deliveries: await db.delivery.count(),
      settlements: await db.settlement.count(),
      reviews: await db.review.count(),
      notifications: await db.notification.count(),
    };
  }

  it('마켓 공고와 프로필에 문의해도 원본 공고와 프로필, 지원서와 거래 기록은 그대로다', async () => {
    const visitor = await signup('CLIENT');
    const owner = await signIn(marketIds.client);
    const before = await publicSnapshot();
    const inquiries = api + '/inquiries';
    const targets = [
      { projectId: marketIds.practiceProject },
      { freelancerId: marketIds.practiceFreelancer },
    ];
    for (const target of targets) {
      const room = await visitor.post(inquiries).send(target).expect(200);
      await visitor
        .post(inquiries + '/' + room.body.id + '/messages')
        .send({ requestId: randomUUID(), text: '다음 달에 작업이 가능할까요?' })
        .expect(201);
    }

    // 자동 답변은 만들지 않는다. 공고 주인에게는 본인의 공고 문의 한 건만 보인다.
    const sent = (await visitor.get(api + '/inbox').expect(200)).body;
    expect(sent.items).toHaveLength(2);
    expect(sent.unreadCount).toBe(0);
    const received = (await owner.get(api + '/inbox').expect(200)).body;
    expect(received.items).toHaveLength(1);
    expect(received.items[0].project.id).toBe(marketIds.practiceProject);
    expect(received.unreadCount).toBe(1);
    expect(await publicSnapshot()).toEqual(before);
  });

  it('개인 거래 계약서는 서명한 본인만 결제 전부터 내려받을 수 있다', async () => {
    const owner = await signup('FREELANCER');
    const other = await signup('FREELANCER');
    const created = await owner.post(practice).send(proposal).expect(200);
    const path = practice + '/' + created.body.id;
    const pdf = path + '/pdf';
    await agent().get(pdf).expect(401);
    await owner.get(pdf).expect(409);
    await other.get(pdf).expect(404);
    const signed = await owner
      .post(path + '/actions')
      .send(signature)
      .expect(200);
    await other.get(pdf).expect(404);
    const download = await owner
      .get(pdf)
      .expect(200)
      .expect('Content-Type', /application\/pdf/)
      .expect('Content-Disposition', 'attachment; filename=WorkBridge-practice-contract.pdf')
      .expect('Cache-Control', 'private, no-store');
    expect(Buffer.from(download.body).toString('ascii', 0, 5)).toBe('%PDF-');
    // 문서를 내려받아도 단계와 버전, 서명 정보는 그대로여야 한다.
    await owner.get(path).expect(200, signed.body);
  });

  it('동일 공고를 두 일반 회원이 따로 체험하고 중복 생성·타인 접근·동시 서명·금액 변조를 막는다', async () => {
    const first = await signup('CLIENT');
    const other = await signup('CLIENT');
    const before = await publicSnapshot();
    const actor = (await other.get(api + '/me').expect(200)).body.id as string;
    await agent().post(practice).send(proposal).expect(401);
    await first
      .post(practice)
      .send({ ...proposal, targetId: 'ordinary-project' })
      .expect(400);
    /** 같은 제안으로 개인 거래 시작을 반복해 중복 생성 여부를 확인한다. */
    const start = () => first.post(practice).send(proposal).expect(200);
    const [left, right] = await Promise.all([start(), start()]);
    const id = left.body.id as string;
    expect(right.body.id).toBe(id);
    // 개인 지원은 공개 지원서에 기록되지 않는다. 본인 추천에서만 해당 공고가 빠져야 한다.
    expect(await recommendedIds(first)).not.toContain(proposal.targetId);
    expect(await recommendedIds(other)).toContain(proposal.targetId);
    const second = await other.post(practice).send(proposal).expect(200);
    expect(second.body.id).not.toBe(id);
    expect((await first.get(practice).expect(200)).body).toHaveLength(1);
    const path = practice + '/' + id;
    await other.get(path).expect(404);
    await other
      .post(path + '/actions')
      .send(signature)
      .expect(404);
    const { withActor } = await import('../src/lib/prisma.js');
    expect(await withActor(actor, (tx) => tx.practiceTrade.count({ where: { id } }))).toBe(0);
    expect(await prisma.practiceTrade.count({ where: { id } })).toBe(0);
    await first
      .post(path + '/order')
      .send({ version: 0 })
      .expect(409);
    /** 같은 계약 버전과 서명 내용을 전송해 재요청 처리 결과를 대조한다. */
    const sign = () => first.post(path + '/actions').send(signature);
    expect((await Promise.all([sign(), sign()])).map((r) => r.status).sort()).toEqual([200, 409]);
    /** 서명이 끝난 건의 주문을 요청해 결제 번호와 금액이 유지되는지 확인한다. */
    const order = () =>
      first
        .post(path + '/order')
        .send({ version: 1 })
        .expect(200);
    const { orderId, amount } = (await order()).body;
    expect(amount).toBe(proposal.amount);
    expect((await order()).body.orderId).toBe(orderId);
    const paymentKey = gateway.register(orderId, amount);
    const payment = { orderId, amount, paymentKey };
    await other
      .post(path + '/confirm')
      .send(payment)
      .expect(404);
    await first
      .post(path + '/confirm')
      .send({ ...payment, amount: amount + 1 })
      .expect(400);
    expect(gateway.calls.filter((call) => call.orderId === orderId)).toHaveLength(0);
    /** 한 주문에 대해 같은 승인 요청을 반복할 수 있게 결제 정보를 고정한다. */
    const confirm = () =>
      first
        .post(path + '/confirm')
        .send(payment)
        .expect(200);
    await Promise.all([confirm(), confirm()]);
    const paid = (await first.get(path).expect(200)).body;
    expect(paid).toMatchObject({
      status: 'ACTIVE',
      provider: 'TOSS',
      version: 2,
      paymentPending: false,
    });
    expect(paid).not.toHaveProperty('paymentKey');
    expect(paid).not.toHaveProperty('orderId');
    expect(
      gateway.calls.filter((call) => call.orderId === orderId && call.action === 'confirm'),
    ).toHaveLength(1);
    /** 서명부터 후기까지 같은 회원의 같은 거래에 동작별 입력을 보낸다. */
    const act = (body: object) => first.post(path + '/actions').send(body);
    await act({ action: 'APPROVE', version: 2 }).expect(409);
    await act({ ...review, version: 2 }).expect(409);
    const settled = await act({
      action: 'DELIVER',
      version: 2,
      message: '납품 예시를 제출합니다.',
    }).expect(200);
    expect(settled.body).toMatchObject({ status: 'COMPLETED', fee: 100, net: 909 });
    const done = await act(review).expect(200);
    expect(done.body).toMatchObject({
      status: 'REVIEWED',
      rating: 4,
      partnerRating: 5,
      partnerComment: expect.any(String),
    });
    await act(review).expect(409);
    expect((await other.get(practice).expect(200)).body).toEqual([second.body]);
    expect(await publicSnapshot()).toEqual(before);
    expect(await recommendedIds(first)).not.toContain(proposal.targetId);
    expect((await start()).body.id).not.toBe(id);
  }, 30000);

  it('직접 의뢰 체험은 자동 납품과 검수 승인으로 정산하고 공개 거래와 평판은 그대로 둔다', async () => {
    const member = await signup('CLIENT');
    const before = await publicSnapshot();
    const direct = {
      ...proposal,
      kind: 'DIRECT',
      title: '포트폴리오 시연',
      targetId: marketIds.practiceFreelancer,
    };
    const row = await member.post(practice).send(direct).expect(200);
    /** 새로 만든 개인 거래에 회원의 현재 세션으로 단계별 동작을 요청한다. */
    const act = (body: object) => member.post(practice + '/' + row.body.id + '/actions').send(body);
    await act(signature).expect(200);
    const paid = await act({ action: 'PAY', version: 1 }).expect(200);
    expect(paid.body).toMatchObject({
      status: 'DELIVERED',
      provider: 'MOCK',
      delivery: expect.any(String),
    });
    await act({ action: 'DELIVER', version: 2, message: '잘못된 역할' }).expect(409);
    /** 같은 버전의 검수 승인을 반복해 정산이 한 번만 확정되는지 확인한다. */
    const approve = () => act({ action: 'APPROVE', version: 2 });
    const results = await Promise.all([approve(), approve()]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.status === 200)?.body).toMatchObject({
      status: 'COMPLETED',
      fee: 100,
      net: 909,
    });
    const done = await act(review).expect(200);
    expect(done.body).toMatchObject({
      status: 'REVIEWED',
      rating: 4,
      partnerRating: 5,
      partnerComment: expect.any(String),
    });
    // 직접 의뢰의 후기를 등록해도 저장한 서명으로 같은 계약서를 다시 받을 수 있다.
    await member
      .get(practice + '/' + row.body.id + '/pdf')
      .expect(200)
      .expect('Content-Type', /application\/pdf/);
    expect(await publicSnapshot()).toEqual(before);
    expect(gateway.unexpected).toEqual([]);
  });

  it('카드 승인 응답이 유실되면 새 주문과 모의 결제를 차단하고 조회만으로 복구한다', async () => {
    const member = await signup('CLIENT');
    const created = await member.post(practice).send(proposal).expect(200);
    const path = practice + '/' + created.body.id;
    await member
      .post(path + '/actions')
      .send(signature)
      .expect(200);
    const { orderId, amount } = (
      await member
        .post(path + '/order')
        .send({ version: 1 })
        .expect(200)
    ).body;
    const paymentKey = gateway.register(orderId, amount);
    try {
      /** 가상 결제사가 승인을 처리한 뒤 응답만 유실되는 상황을 만들어 상태 조회로 복구되는지 검사한다. */
      const lost: typeof fetch = async (input, init) => {
        if (init?.method === 'POST') await gateway.fetch(input, init);
        throw new Error('가상 응답 유실');
      };
      vi.stubGlobal('fetch', lost);
      const result = await member
        .post(path + '/confirm')
        .send({ paymentKey, orderId, amount })
        .expect(200);
      expect(result.body).toMatchObject({ paymentPending: true, provider: null, status: 'SIGNED' });
      await member
        .post(path + '/order')
        .send({ version: 1 })
        .expect(409);
      await member
        .post(path + '/actions')
        .send({ action: 'PAY', version: 1 })
        .expect(409);
    } finally {
      vi.stubGlobal('fetch', gateway.fetch);
    }
    const recovered = await member
      .post(path + '/reconcile')
      .send({})
      .expect(200);
    expect(recovered.body).toMatchObject({ paymentPending: false, status: 'ACTIVE', provider: 'TOSS' });
    expect(gateway.calls.filter((call) => call.orderId === orderId).map((call) => call.action)).toEqual([
      'confirm',
      'lookup',
    ]);
    expect(gateway.unexpected).toEqual([]);
  });

  it('승인 요청이 겹쳐도 토스를 한 번만 호출하고 거절된 옛 주문에는 새 결제 결과를 반환하지 않는다', async () => {
    const member = await signup('CLIENT');
    const created = await member.post(practice).send(proposal).expect(200);
    const path = practice + '/' + created.body.id;
    await member
      .post(path + '/actions')
      .send(signature)
      .expect(200);
    /** 거절 직후 이전 버전으로는 새 주문을 발급할 수 없도록 요청마다 버전을 명시한다. */
    const order = (version: number) => member.post(path + '/order').send({ version });
    const { orderId, amount } = (await order(1).expect(200)).body;
    const payment = { orderId, amount, paymentKey: 'expired_' + randomUUID() };

    // 첫 승인 응답만 늦추고, 다른 탭의 명시적 조회에는 바로 주문 만료를 알려 준다.
    let release!: () => void;
    const waiting = new Promise<void>((resolve) => {
      release = resolve;
    });
    /** 원래 주문과 일치하는 만료 응답을 요청마다 새로 만들어 돌려준다. */
    const expired = () =>
      Response.json({ ...payment, totalAmount: amount, currency: 'KRW', status: 'EXPIRED' });
    const delayed = vi
      .fn<typeof fetch>(async () => expired())
      .mockImplementationOnce(async () => {
        await waiting;
        return expired();
      });
    vi.stubGlobal('fetch', delayed);
    /** 같은 결제창에서 보낸 정보로 첫 승인과 중복 승인을 요청한다. */
    const confirm = () => member.post(path + '/confirm').send(payment);
    const first = confirm().then((response) => response);
    try {
      await vi.waitFor(() => expect(delayed).toHaveBeenCalledOnce());
      const duplicate = await confirm().expect(200);
      expect(duplicate.body).toMatchObject({ paymentPending: true, provider: null, version: 1 });
      expect(delayed).toHaveBeenCalledOnce();
      const refused = await member
        .post(path + '/reconcile')
        .send({})
        .expect(409);
      expect(refused.body.code).toBe('PAYMENT_DECLINED');
      expect(delayed).toHaveBeenCalledTimes(2);

      // 첫 응답이 도착하기 전에 거절을 확인한 탭에서 새 주문의 승인을 끝낸다.
      vi.stubGlobal('fetch', gateway.fetch);
      await order(1).expect(409);
      const next = (await order(2).expect(200)).body;
      expect(next.orderId).not.toBe(orderId);
      const paymentKey = gateway.register(next.orderId, next.amount);
      await member
        .post(path + '/confirm')
        .send({ ...next, paymentKey })
        .expect(200);
    } finally {
      release();
      vi.stubGlobal('fetch', gateway.fetch);
      await first;
    }
    expect(await first).toMatchObject({ status: 409, body: { code: 'STAGE_CHANGED' } });
    const current = await member.get(path).expect(200);
    expect(current.body).toMatchObject({ status: 'ACTIVE', provider: 'TOSS', version: 3 });
    expect(gateway.unexpected).toEqual([]);
  });

  it('개인 추천은 지원 가능한 마켓 공고 24번까지 포함하고 동점이면 최신 10건만 반환한다', async () => {
    const member = await signup('CLIENT');
    // 임시 DB의 기존 01·02번에 03~25번을 더한다. 가장 최근인 25번은 개인 지원 대상이 아니다.
    const posts = Array.from({ length: 23 }, (_, index) => ({
      id: 'wb-market-project-' + String(index + 3).padStart(2, '0'),
      ownerId: marketIds.client,
      status: 'OPEN' as const,
      title: '화면 설계 ' + (index + 3),
      description: '신청 화면을 설계해 주세요.',
      category: '디자인',
      budget: 1_000_000,
      duration: 10,
      createdAt: new Date(Date.now() + index),
      deadline: new Date(Date.now() + 86_400_000),
    }));
    await db.project.createMany({ data: posts });
    const expected = posts
      .slice(-11, -1)
      .reverse()
      .map((post) => post.id);
    expect(await recommendedIds(member)).toEqual(expected);
  });
});
