/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 도전 10의 관리자 통계를 원본 거래와 대조한다. 한국 날짜 경계와 직전 기간의 필터, 권한 회수를 확인한다.
 */

import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { Prisma } from '../src/generated/prisma/client.js';
import { fixtures } from './test-owner.js';
import { tradeDatabaseUrl } from './trade-database.js';

const query = { from: '2059-02-01', to: '2059-02-01' };
const followingDay = { from: '2059-02-02', to: '2059-02-02' };
const start = new Date('2059-02-01T00:00:00.000+09:00');
const last = new Date('2059-02-01T23:59:59.999+09:00');
const nextDay = new Date('2059-02-02T00:00:00.000+09:00');
const clientId = randomUUID();
const freelancerId = randomUUID();
// 기존 DB 집계 함수가 일반 회원으로 분류하는 마켓 회원을 첫날에만 넣어 기간별 보정을 검증한다.
const marketId = 'wb-market-client-' + BigInt('0x' + randomUUID().replaceAll('-', '')).toString();
const paths = '/api/v1/admin/metrics';

/** 지정한 유형의 거래를 준비해 승인, 환불, 지급 중 어느 값이 통계에 포함되어야 하는지 구분한다. */
async function addTrade(tx: Prisma.TransactionClient, category: 'REFUND' | 'PAYOUT' | 'SEED') {
  const amount = category === 'PAYOUT' ? 10007 : 8000;
  const status = category === 'REFUND' ? 'REFUNDED' : 'COMPLETED';
  const { id: projectId } = await tx.project.create({
    data: {
      ownerId: clientId,
      title: '통계 표본',
      category: '개발',
      description: '통계 검증',
      budget: amount,
      duration: 1,
      deadline: last,
      status,
      createdAt: start,
    },
  });
  const { id: applicationId } = await tx.application.create({
    data: { projectId, freelancerId, amount, duration: 1, message: '지원', status: 'ACCEPTED' },
  });
  const { id: contractId } = await tx.contract.create({
    data: {
      id:
        category === 'SEED'
          ? 'trade-contract-' + BigInt('0x' + randomUUID().replaceAll('-', '')).toString()
          : randomUUID(),
      clientId,
      freelancerId,
      projectId,
      applicationId,
      status,
      amount,
      createdAt: start,
    },
  });
  const { id: paymentId } = await tx.payment.create({
    data: {
      orderId: randomUUID(),
      contractId,
      provider: 'MOCK',
      status: category === 'REFUND' ? 'REFUNDED' : 'RELEASED',
      amount,
      heldAt: start,
    },
  });
  await tx.paymentEvent.createMany({
    data: [
      { id: randomUUID(), paymentId, result: 'DONE' },
      { id: randomUUID(), paymentId, result: 'DONE' },
    ],
  });
  if (category === 'REFUND') {
    await tx.refund.create({
      data: {
        paymentId,
        requestedBy: clientId,
        amount,
        status: 'REFUNDED',
        processedAt: nextDay,
        reason: '후속 환불',
      },
    });
  } else {
    const feeAmount = Math.floor(amount / 10);
    await tx.settlement.create({
      data: {
        paymentId,
        contractId,
        amount,
        feeRate: 10,
        feeAmount,
        netAmount: amount - feeAmount,
        createdAt: last,
      },
    });
  }
}

describe.runIf(process.env.WORKBRIDGE_INTEGRATION === '1')('운영 통계 권한과 집계 시각', () => {
  let app: typeof import('../src/app.js').app;
  let db: typeof import('../src/lib/prisma.js');
  let operator: Awaited<ReturnType<typeof signUp>>;
  /** 회원의 세션과 ID를 생성해 권한을 부여하거나 회수한 전후에 같은 세션으로 통계를 조회한다. */
  async function signUp() {
    const browser = request.agent(app).set('Origin', 'http://localhost:3000');
    const response = await browser
      .post('/api/auth/sign-up/email')
      .send({ email: randomUUID() + '@example.com', password: randomUUID(), name: '통계 담당' })
      .expect(200);
    return { browser, id: response.body.user.id as string };
  }
  // 일회용 DB에만 연결한 뒤 두 날짜에 걸쳐 승인과 환불이 일어난 거래를 준비한다.
  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', tradeDatabaseUrl('app'));
    vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:4000');
    vi.stubEnv('FRONTEND_ORIGIN', 'http://localhost:3000');
    vi.stubEnv('BETTER_AUTH_SECRET', randomUUID() + randomUUID());
    ({ app } = await import('../src/app.js'));
    db = await import('../src/lib/prisma.js');
    operator = await signUp();
    // 원본 거래는 임시 DB 소유자 권한으로 만든다. 이후 통계는 통계 조회 권한만 받은 별도 회원으로 요청한다.
    await fixtures((owner) =>
      owner.$transaction(async (tx) => {
        await tx.user.createMany({
          data: [
            { id: clientId, email: clientId + '@example.com', name: '의뢰인', createdAt: start },
            { id: marketId, email: marketId + '@example.com', name: '예시 회원', createdAt: start },
            {
              id: freelancerId,
              email: freelancerId + '@example.com',
              name: '프리랜서',
              createdAt: nextDay,
            },
          ],
        });
        await tx.adminGrant.create({ data: { userId: operator.id, permission: 'METRICS' } });
        await addTrade(tx, 'REFUND');
        await addTrade(tx, 'PAYOUT');
        await addTrade(tx, 'SEED');
      }),
    );
  }, 30000);
  // 이 검사에서 만든 거래와 회원만 지우고, 정리 중 오류가 발생해도 앱 연결과 환경 설정을 복원한다.
  afterAll(async () => {
    try {
      if (operator)
        await fixtures((owner) =>
          owner.$transaction(async (tx) => {
            const contract = { clientId };
            await tx.settlement.deleteMany({ where: { contract } });
            await tx.payment.deleteMany({ where: { contract } });
            await tx.contract.deleteMany({ where: contract });
            await tx.application.deleteMany({ where: { freelancerId } });
            await tx.project.deleteMany({ where: { ownerId: clientId } });
            await tx.user.deleteMany({
              where: { id: { in: [operator.id, clientId, freelancerId, marketId] } },
            });
          }),
        );
    } finally {
      await db?.prisma.$disconnect();
      vi.unstubAllEnvs();
    }
  });

  it('한국 자정의 원본 시각을 두 연결에서 동일한 순간으로 해석한다', async () => {
    // 한국 자정을 시간대 표기와 무관한 숫자로 비교한다. DB의 초 단위 시각에 1,000을 곱해 JS의 밀리초 단위로 맞춘다.
    const [stored] = await fixtures(
      (owner) =>
        owner.$queryRaw<{ milliseconds: bigint }[]>`
        SELECT (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS milliseconds
        FROM public.users WHERE id = ${clientId}
      `,
    );
    expect(stored.milliseconds).toBe(BigInt(start.getTime()));
    const client = await db.prisma.user.findUniqueOrThrow({
      where: { id: clientId },
      select: { createdAt: true },
    });
    expect(client.createdAt).toEqual(start);
  });

  it('비회원의 비교 요청과 잘못된 비교 방식, 직전 기간이 1년 1월 1일보다 앞선 요청을 거부한다', async () => {
    await request(app).get(paths).expect(401);
    await request(app).get(paths).query({ compare: 'previous' }).expect(401);
    await operator.browser.get(paths).query({ to: query.to }).expect(400);
    await operator.browser
      .get(paths)
      .query({ ...query, compare: 'year' })
      .expect(400);
    await operator.browser
      .get(paths)
      .query({ from: '0001-01-02', to: '0001-01-03', compare: 'previous' })
      .expect(400);
  });

  it('비교를 생략하면 기존 응답을 유지하고 승인 이벤트 중복 없이 정산 원본을 집계한다', async () => {
    const { body } = await operator.browser
      .get(paths)
      .query(query)
      .expect('Cache-Control', /no-store/)
      .expect(200);
    expect(body).toEqual({
      ...query,
      scope: 'TEST',
      newMembers: 1,
      postedProjects: 3,
      approvals: { count: 2, amount: 18007 },
      refunds: { count: 0, amount: 0 },
      settlements: { count: 1, amount: 10007, feeAmount: 1000, netAmount: 9007 },
      contractsByStatus: expect.arrayContaining([
        { status: 'COMPLETED', count: 1 },
        { status: 'REFUNDED', count: 1 },
      ]),
    });
    const later = await operator.browser.get(paths).query(followingDay).expect(200);
    expect(later.body).toMatchObject({
      newMembers: 1,
      postedProjects: 0,
      approvals: { count: 0 },
      refunds: { amount: 8000, count: 1 },
    });
    const seed = await operator.browser
      .get(paths)
      .query({ ...query, scope: 'SEED' })
      .expect(200);
    expect(seed.body).toMatchObject({
      approvals: { count: 1, amount: 8000 },
      settlements: { feeAmount: 800 },
    });
    const completed = await operator.browser
      .get(paths)
      .query({ ...query, scope: 'ALL', status: 'COMPLETED' })
      .expect(200);
    expect(completed.body).toMatchObject({
      approvals: { count: 2, amount: 18007 },
      settlements: { feeAmount: 1800 },
    });
  });

  it('환불된 계약의 승인과 환불을 각 처리일에 나누고 회원과 공고에는 거래 상태를 적용하지 않는다', async () => {
    const filters = { scope: 'ALL', status: 'REFUNDED' };
    const { body } = await operator.browser
      .get(paths)
      .query({ ...followingDay, ...filters, compare: 'previous' })
      .expect('Cache-Control', /no-store/)
      .expect(200);
    // 다음 날 자정에 환불한 거래다. 첫날 승인과 둘째 날 환불이 각 기간에 한 번씩만 나타나야 한다.
    const noSettlements = { count: 0, amount: 0, feeAmount: 0, netAmount: 0 };
    expect(body).toEqual({
      ...followingDay,
      ...filters,
      newMembers: 1,
      postedProjects: 0,
      contractsByStatus: [],
      approvals: { count: 0, amount: 0 },
      refunds: { count: 1, amount: 8000 },
      settlements: noSettlements,
      previous: {
        ...query,
        ...filters,
        newMembers: 2,
        postedProjects: 3,
        contractsByStatus: [{ status: 'REFUNDED', count: 1 }],
        approvals: { count: 1, amount: 8000 },
        refunds: { count: 0, amount: 0 },
        settlements: noSettlements,
      },
    });
  });

  it('직전 기간에도 초기 자료만 골라 마켓 회원과 완료 계약의 수수료를 집계한다', async () => {
    const filters = { scope: 'SEED', status: 'COMPLETED' };
    const { body } = await operator.browser
      .get(paths)
      .query({ ...followingDay, ...filters, compare: 'previous' })
      .expect(200);
    expect(body).toMatchObject({
      ...filters,
      newMembers: 0,
      settlements: { count: 0, feeAmount: 0 },
      previous: {
        ...query,
        ...filters,
        newMembers: 1,
        postedProjects: 0,
        contractsByStatus: [{ status: 'COMPLETED', count: 1 }],
        settlements: { count: 1, amount: 8000, feeAmount: 800, netAmount: 7200 },
      },
    });
  });

  it('통계 조회자는 개별 결제에 접근하지 못하고 권한 회수 즉시 기존 세션과 DB 조회가 모두 차단된다', async () => {
    expect(
      await db.withActor(operator.id, (tx) => tx.payment.count({ where: { contract: { clientId } } })),
    ).toBe(0);
    const where = { userId: operator.id, permission: 'METRICS' as const };
    await fixtures((owner) => owner.adminGrant.updateMany({ where, data: { revokedAt: new Date() } }));
    try {
      await operator.browser.get(paths).query(query).expect(403);
      await operator.browser
        .get(paths)
        .query({ ...query, compare: 'previous' })
        .expect(403);
      // 권한 회수가 API에서만 적용된다면 직접 SQL로는 통계가 새어 나올 수 있다. DB 함수도 합계 대신 null을 돌려줘야 한다.
      const rows = await db.withActor(
        operator.id,
        (tx) => tx.$queryRaw`SELECT public.wb_metrics('2059-02-01','2059-02-01','ALL',NULL) AS totals`,
      );
      expect(rows).toEqual([{ totals: null }]);
    } finally {
      await fixtures((owner) => owner.adminGrant.updateMany({ where, data: { revokedAt: null } }));
    }
  });
});
