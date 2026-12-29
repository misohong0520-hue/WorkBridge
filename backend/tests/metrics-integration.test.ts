/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 관리자 지표를 원본 거래와 대조한다. 한국 날짜 경계와 조회 권한 회수가 양쪽에 반영되는지 확인한다.
 */

import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { Prisma } from '../src/generated/prisma/client.js';
import { fixtures } from './test-owner.js';
import { tradeDatabaseUrl } from './trade-database.js';

const query = { from: '2059-02-01', to: '2059-02-01' };
const start = new Date('2059-02-01T00:00:00.000+09:00');
const last = new Date('2059-02-01T23:59:59.999+09:00');
const nextDay = new Date('2059-02-02T00:00:00.000+09:00');
const clientId = randomUUID();
const freelancerId = randomUUID();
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
            await tx.user.deleteMany({ where: { id: { in: [operator.id, clientId, freelancerId] } } });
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

  it('승인 이벤트 중복을 무시하고 한국 시간 경계와 정산 원본을 기준으로 집계한다', async () => {
    await request(app).get(paths).expect(401);
    await operator.browser.get(paths).query({ to: query.to }).expect(400);
    const { body } = await operator.browser.get(paths).query(query).expect(200);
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
    const later = await operator.browser
      .get(paths)
      .query({ from: '2059-02-02', to: '2059-02-02' })
      .expect(200);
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

  it('통계 조회자는 개별 결제에 접근하지 못하고 권한 회수 즉시 기존 세션과 DB 조회가 모두 차단된다', async () => {
    expect(
      await db.withActor(operator.id, (tx) => tx.payment.count({ where: { contract: { clientId } } })),
    ).toBe(0);
    const where = { userId: operator.id, permission: 'METRICS' as const };
    await fixtures((owner) => owner.adminGrant.updateMany({ where, data: { revokedAt: new Date() } }));
    try {
      await operator.browser.get(paths).query(query).expect(403);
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
