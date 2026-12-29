/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 완료한 계약의 후기 작성 권한과 응답 명세, 중복 방지, 역할별 평판과 프로필 공개 여부에 따른 알림의 도착 화면을 검증한다.
 */

import { randomUUID } from 'node:crypto';

import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { Prisma } from '../src/generated/prisma/client.js';
import { openapiDocument } from '../src/openapi/index.js';
import { fixtures, localIntegrationUrl } from './test-owner.js';

vi.mock('../src/lib/auth.js', () => ({
  auth: {
    api: {
      /** 헤더의 작성자 ID를 세션에 연결해 당사자와 무관한 회원의 요청을 구분한다. */
      getSession: async ({ headers }: { headers: Headers }) => {
        const id = headers.get('actor');
        return { response: id ? { user: { id } } : null, headers: new Headers() };
      },
    },
  },
}));

/** 지정한 두 회원 사이에 후기 작성 조건을 갖춘 완료 거래를 만들어 다른 거래와 구분한다. */
async function completedTrade(tx: Prisma.TransactionClient, clientId: string, freelancerId: string) {
  const amount = 10_000;
  const { id: projectId } = await tx.project.create({
    data: {
      ownerId: clientId,
      title: '평판 검증',
      category: '개발',
      description: '테스트',
      budget: amount,
      duration: 2,
      deadline: new Date(),
      status: 'COMPLETED',
    },
  });
  const { id: applicationId } = await tx.application.create({
    data: {
      projectId,
      freelancerId,
      amount,
      duration: 2,
      message: '지원',
      status: 'ACCEPTED',
    },
  });
  const { id } = await tx.contract.create({
    data: {
      projectId,
      applicationId,
      freelancerId,
      clientId,
      amount,
      status: 'COMPLETED',
      completedAt: new Date(),
    },
  });
  return id;
}

describe.runIf(process.env.WORKBRIDGE_INTEGRATION === '1')('완료 거래의 양방향 평판과 알림', () => {
  const app = express();
  const client = randomUUID(),
    anotherClient = randomUUID();
  const freelancer = randomUUID(),
    anotherFreelancer = randomUUID();
  const users = [client, anotherClient, freelancer, anotherFreelancer];
  const owners = [client, anotherClient];
  let current: string;
  let db: typeof import('../src/lib/prisma.js');

  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', localIntegrationUrl());
    vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:4000');
    vi.stubEnv('FRONTEND_ORIGIN', 'http://localhost:3000');
    vi.stubEnv('BETTER_AUTH_SECRET', randomUUID() + randomUUID());
    db = await import('../src/lib/prisma.js');
    const { profileRouter } = await import('../src/modules/profile/profile.route.js');
    const { commerceRouter } = await import('../src/modules/contracts/contract.route.js');
    const { notificationRouter } = await import('../src/modules/notifications/notification.route.js');
    const { errorHandler } = await import('../src/middleware/error.middleware.js');
    app.use(express.json(), profileRouter, commerceRouter, notificationRouter, errorHandler);
    current = await fixtures((owner) =>
      owner.$transaction(async (tx) => {
        for (const id of users) {
          await tx.user.create({
            data: {
              id,
              name: id,
              email: id + '@example.com',
              profile: { create: { role: owners.includes(id) ? 'CLIENT' : 'FREELANCER' } },
            },
          });
        }
        // 두 회원이 각각 다른 상대에게 받은 과거 평점을 준비한다. 새 평가 뒤 평균에 예전 점수까지 반영되는지 확인할 기준이다.
        const first = await completedTrade(tx, client, anotherFreelancer);
        const second = await completedTrade(tx, anotherClient, freelancer);
        await tx.review.createMany({
          data: [
            {
              authorId: anotherFreelancer,
              targetId: client,
              contractId: first,
              rating: 3,
              comment: '첫 협업',
            },
            {
              authorId: anotherClient,
              targetId: freelancer,
              contractId: second,
              rating: 4,
              comment: '지난 프로젝트',
            },
          ],
        });
        return completedTrade(tx, client, freelancer);
      }),
    );
  }, 30000);
  afterAll(async () => {
    try {
      if (db)
        await fixtures((owner) =>
          owner.$transaction(async (tx) => {
            await tx.review.deleteMany({ where: { authorId: { in: users } } });
            // 첫 활동과 반대 역할로 참여한 거래도 이번 검사에서 만든 회원 기준으로만 정리한다.
            await tx.contract.deleteMany({ where: { clientId: { in: users } } });
            await tx.application.deleteMany({ where: { freelancerId: { in: users } } });
            await tx.project.deleteMany({ where: { ownerId: { in: users } } });
            await tx.user.deleteMany({ where: { id: { in: users } } });
          }),
        );
    } finally {
      await db?.prisma.$disconnect();
      vi.unstubAllEnvs();
    }
  });

  it('상대 역할 태그와 중복·수정을 막고 태그 없는 후기까지 양쪽 평점에 포함한다', async () => {
    const path = '/contracts/' + current + '/reviews';
    const clientReview = { rating: 5, comment: '완성도가 높습니다.', tags: ['책임감', '기술력'] };
    const freelancerReview = { rating: 4, comment: '협업하기 좋았습니다.', tags: ['신속한 피드백'] };
    /** 같은 후기에 대한 요청의 작성자만 바꿔 평가 방향과 접근 권한을 확인한다. */
    const write = (author: string) => request(app).post(path).set('actor', author);
    await write(client).send(freelancerReview).expect(400);
    await write(freelancer).send(clientReview).expect(400);
    await write(client).send(clientReview).expect(201);
    await write(freelancer).send(freelancerReview).expect(201);
    await write(client).send(clientReview).expect(409);
    await request(app).patch(path).set('actor', client).send(clientReview).expect(404);
    for (const [id, base, review, average] of [
      [client, 'clients', freelancerReview, 3.5],
      [freelancer, 'freelancers', clientReview, 4.5],
    ] as const) {
      const profile = '/' + base + '/' + id;
      const { body } = await request(app).get(profile).expect(200);
      expect(body).toMatchObject({ reviewCount: 2, averageRating: average });
      expect(body.reviewsReceived).toEqual(
        expect.arrayContaining([expect.objectContaining(review), expect.objectContaining({ tags: [] })]),
      );
      expect(body).not.toHaveProperty('email');
      for (const entry of body.reviewsReceived) {
        expect(entry).not.toHaveProperty('authorId');
        expect(entry).not.toHaveProperty('contractId');
      }
      const notices = await request(app).get('/notifications').set('actor', id).expect(200);
      expect(notices.body.items).toMatchObject([{ type: 'REVIEW_CREATED', link: profile + '#reviews' }]);
    }
  });

  it('첫 활동과 반대 역할의 프로필을 닫아도 받은 후기는 계약에서 열리고 다시 공개하면 원래 주소로 돌아간다', async () => {
    const id = await fixtures((owner) =>
      owner.$transaction((tx) => completedTrade(tx, anotherFreelancer, anotherClient)),
    );
    const contract = '/contracts/' + id;
    for (const [recipient, author, role, page, visible, hidden] of [
      [
        anotherClient,
        anotherFreelancer,
        'FREELANCER',
        'freelancers',
        { category: '개발', skills: ['React'] },
        { category: null },
      ],
      [
        anotherFreelancer,
        anotherClient,
        'CLIENT',
        'clients',
        { companyName: '개인', industry: '교육' },
        { industry: '' },
      ],
    ] as const) {
      /** 후기를 받는 회원의 프로필 항목을 바꿔 공개 조건을 조절한다. */
      const edit = () => request(app).patch('/me/profile').set('actor', recipient);
      /** 같은 수신자의 알림 목록을 다시 요청해 현재 열 수 있는 주소를 확인한다. */
      const inbox = () => request(app).get('/notifications').set('actor', recipient).expect(200);
      const profile = '/' + page + '/' + recipient;
      await edit().send(visible).expect(200);
      const review = await request(app)
        .post(contract + '/reviews')
        .set('actor', author)
        .send({ rating: 5, comment: '다음에도 함께해요.' })
        .expect(201);
      expect(review.body).toMatchObject({ targetId: recipient, targetRole: role, tags: [] });
      // 명세는 추가 필드를 허용하지 않는다. 실제 응답의 역할과 태그 등 모든 필드가 빠짐없이 문서화되어야 한다.
      const schema = openapiDocument.components?.schemas?.Review;
      expect(schema).toMatchObject({
        required: expect.arrayContaining(['targetRole', 'tags']),
        properties: { targetRole: { enum: expect.arrayContaining([role, null]) } },
      });
      if (!schema || !('properties' in schema) || !schema.properties)
        throw new Error('후기 응답 명세가 없습니다.');
      expect(Object.keys(schema.properties).sort()).toEqual(Object.keys(review.body).sort());
      const [notice] = (await inbox()).body.items;
      expect(notice.link).toBe(profile + '#reviews');
      expect(notice).not.toHaveProperty('eventKey');

      // 알림 목록을 열어 둔 사이 공개 조건이 바뀌면 클릭 시 받는 응답에서 최신 경로를 확인해야 한다.
      await edit().send(hidden).expect(200);
      await request(app).get(profile).expect(404);
      const path = '/notifications/' + notice.id + '/read';
      await request(app).patch(path).set('actor', author).expect(404);
      const read = await request(app).patch(path).set('actor', recipient).expect(200);
      expect(read.body.link).toBe(contract);
      expect(read.body).not.toHaveProperty('eventKey');
      expect((await inbox()).body.items[0].link).toBe(contract);
      const detail = await request(app).get(contract).set('actor', recipient).expect(200);
      expect(detail.body.reviews).toContainEqual(review.body);

      await edit().send(visible).expect(200);
      const reopened = await request(app).patch(path).set('actor', recipient).expect(200);
      expect(reopened.body).toMatchObject({ link: notice.link, readAt: read.body.readAt });
      const published = await request(app).get(profile).expect(200);
      expect(published.body.reviewsReceived).toMatchObject([{ id: review.body.id }]);
    }
  });
});
