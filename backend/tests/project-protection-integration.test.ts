/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 공고의 검색 조건과 조회 시점, 삭제·동시 수정 때의 거래 조건과 원본 보존을 API와 DB 양쪽에서 확인한다.
 */

import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { fixtures, localIntegrationUrl } from './test-owner.js';

const day = 86_400_000;

/** 각 검사에서 일정을 독립적으로 바꿀 수 있도록 기본 공고 입력을 새로 만든다. */
const projectInput = () => ({
  title: '공고 보존 ' + randomUUID(),
  category: '개발',
  description: '기존 거래 보존 확인',
  skills: ['React'],
  budget: 150000,
  duration: 5,
  deadline: new Date(Date.now() + day * 5).toISOString(),
});
const application = { amount: 130000, duration: 3, message: '지원합니다.' };

describe.runIf(process.env.WORKBRIDGE_INTEGRATION === '1')('공고 원본 보존과 동시 변경', () => {
  let app: typeof import('../src/app.js').app;
  let db: typeof import('../src/lib/prisma.js');
  const ids: string[] = [];
  let owner: Awaited<ReturnType<typeof register>>;
  let freelancer: Awaited<ReturnType<typeof register>>;

  /** 회원 세션과 프로필을 준비해 공고 소유자, 지원자별로 다른 요청을 보낸다. */
  async function register(role: 'CLIENT' | 'FREELANCER') {
    const browser = request.agent(app).set('Origin', 'http://localhost:3000');
    const signup = await browser
      .post('/api/auth/sign-up/email')
      .send({
        email: randomUUID() + '@example.com',
        password: randomUUID(),
        name: role,
      })
      .expect(200);
    const id = signup.body.user.id as string;
    ids.push(id);
    const details =
      role === 'CLIENT'
        ? { companyName: '개인', industry: '교육' }
        : { category: '개발', skills: ['React'], yearsExperience: 2, hourlyRate: 50000 };
    const profile = await browser
      .post('/api/v1/me/profile')
      .send({ role, bio: '개발 프로젝트 소개', ...details });
    expect(profile.status).toBeLessThan(300);
    if (role === 'FREELANCER') {
      const portfolio = await browser
        .post('/api/v1/me/portfolio')
        .send({ title: '테스트', url: 'https://example.com/portfolio' });
      expect(portfolio.status).toBeLessThan(300);
    }
    return { browser, id };
  }

  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', localIntegrationUrl());
    vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:4000');
    vi.stubEnv('FRONTEND_ORIGIN', 'http://localhost:3000');
    vi.stubEnv('BETTER_AUTH_SECRET', randomUUID() + randomUUID());
    ({ app } = await import('../src/app.js'));
    db = await import('../src/lib/prisma.js');
    owner = await register('CLIENT');
    freelancer = await register('FREELANCER');
  }, 30_000);

  afterAll(async () => {
    try {
      if (ids.length)
        await fixtures((db) =>
          db.$transaction(async (tx) => {
            const where = { ownerId: { in: ids } };
            await tx.application.deleteMany({ where: { project: where } });
            await tx.project.deleteMany({ where });
            await tx.user.deleteMany({ where: { id: { in: ids } } });
          }),
        );
    } finally {
      await db?.prisma.$disconnect();
      vi.unstubAllEnvs();
    }
  });

  /** 지정한 입력으로 초안을 저장하고 원래 값, 새 ID와 상세 요청 주소를 묶어 반환한다. */
  async function createDraft(input = projectInput()) {
    const created = await owner.browser.post('/api/v1/projects').send(input).expect(201);
    const id = created.body.id as string;
    return { id, path: '/api/v1/projects/' + id, input };
  }
  /** 초안 등록과 게시를 차례로 실행해 지원 가능한 공고를 준비한다. */
  async function published() {
    const draft = await createDraft();
    await owner.browser.post(draft.path + '/publish').expect(200);
    return draft;
  }

  it('분야의 밑줄·퍼센트·역슬래시를 글자 그대로 비교하고 영문 대소문자는 구분하지 않는다', async () => {
    const input = projectInput();
    const field = await createDraft({ ...input, category: 'API_100%' });
    const similar = await createDraft({ ...input, category: 'APIs1000' });
    const slash = await createDraft({ ...input, category: 'API\\' });
    for (const { path } of [field, similar, slash])
      await owner.browser.post(path + '/publish').expect(200);
    // 제목은 같고 분야만 다른 공고들이다. 검색 패턴으로 처리되면 비슷한 분야까지 나오거나 조회가 실패한다.
    for (const target of [field, slash]) {
      const result = await request(app)
        .get('/api/v1/projects')
        .query({ search: input.title, category: target.input.category.toLowerCase() })
        .expect(200);
      expect(result.body).toMatchObject({ total: 1, items: [{ id: target.id }] });
    }
  });

  it.each(['비회원', '회원'])(
    '%s의 공고 조회 도중 수정돼도 목록과 전체 건수는 같은 시점을 기준으로 한다',
    async (viewer) => {
      const { readAs } = await import('../src/modules/projects/project.query.js');
      const { id, path, input } = await published();
      const where = { title: input.title };
      const userId = viewer === '회원' ? freelancer.id : undefined;
      // 첫 조회와 전체 건수 조회 사이에 다른 연결로 공고를 변경해 동시 수정 순서를 확정한다.
      await readAs(userId, async (tx) => {
        const items = await tx.project.findMany({ where, select: { id: true } });
        expect(items).toEqual([{ id }]);
        await owner.browser.patch(path).send({ title: '변경된 공고' }).expect(200);
        expect(await tx.project.count({ where })).toBe(items.length);
      });
      const next = await request(app).get('/api/v1/projects').query({ search: input.title }).expect(200);
      expect(next.body).toEqual({ items: [], total: 0 });
    },
  );

  it('삭제한 공고의 원본과 북마크를 보존하되 검색·추천·지원·상세·수정에서 제외한다', async () => {
    const { id, path, input } = await published();
    const bookmark = '/api/v1/bookmarks/' + id;
    await freelancer.browser.put(bookmark).expect(200);
    await owner.browser.delete(path).expect(200, { id });
    await request(app).get(path).expect(404);
    await owner.browser.get(path).expect(404);
    await owner.browser.get(path + '/applications').expect(404);
    await owner.browser.patch(path).send({ title: '복구' }).expect(404);
    await owner.browser.delete(path).expect(404);
    await freelancer.browser
      .post(path + '/applications')
      .send(application)
      .expect(404);
    await freelancer.browser.put(bookmark).expect(404);
    const search = await request(app)
      .get('/api/v1/projects')
      .query({ search: input.title, status: 'ALL' })
      .expect(200);
    expect(search.body).toEqual({ items: [], total: 0 });
    for (const [agent, collection] of [
      [owner, 'projects'],
      [freelancer, 'bookmarks'],
      [freelancer, 'recommendations'],
    ] as const) {
      const result = await agent.browser.get('/api/v1/me/' + collection).expect(200);
      expect(result.body).not.toContainEqual(expect.objectContaining({ id }));
    }
    // 목록에서 사라지는 것과 DB에서 없어지는 것은 다르다. 삭제 시각만 기록되고 원본과 북마크가 유지되는지 확인한다.
    const stored = await db.withActor(owner.id, (tx) => tx.project.findUnique({ where: { id } }));
    expect(stored).toMatchObject({ title: input.title, deletedAt: expect.any(Date) });
    expect(
      await db.withActor(freelancer.id, (tx) => tx.bookmark.count({ where: { projectId: id } })),
    ).toBe(1);
  });

  it('삭제한 초안의 견적은 보존하지만 예산 반영과 게시를 차단한다', async () => {
    const { id, path } = await createDraft();
    const estimate = await db.withActor(owner.id, (tx) =>
      tx.estimate.create({
        data: { projectId: id, source: 'MOCK', projectVersion: 1, items: [], total: 50000 },
      }),
    );
    await owner.browser.delete(path).expect(200);
    await owner.browser.post(path + '/publish').expect(404);
    await owner.browser.post('/api/v1/estimates/' + estimate.id + '/apply').expect(404);
    expect(await db.withActor(owner.id, (tx) => tx.estimate.count({ where: { projectId: id } }))).toBe(
      1,
    );
  });

  it('지원 이후 예산과 마감을 고정하지만 같은 값과 일반 내용의 변경은 허용한다', async () => {
    const { path, input } = await published();
    const applied = await freelancer.browser
      .post(path + '/applications')
      .send(application)
      .expect(201);
    await owner.browser.patch(path).send({ budget: 105000 }).expect(409);
    await owner.browser
      .post('/api/v1/applications/' + applied.body.id + '/reject')
      .send({})
      .expect(200);
    await owner.browser
      .patch(path)
      .send({ deadline: new Date(Date.parse(input.deadline) + day * 2).toISOString() })
      .expect(409);
    await owner.browser.delete(path).expect(409);
    const updated = await owner.browser
      .patch(path)
      .send({ ...input, title: '유지 보수' })
      .expect(200);
    expect(updated.body).toMatchObject({ ...input, title: '유지 보수', applicationCount: 1 });
  });

  it('지원과 조건 수정이 경합해도 먼저 확정한 예산을 이후 변경할 수 없다', async () => {
    const { path, input } = await published();
    // 예산 수정이 먼저 끝나면 105,000원으로 지원이 접수된다. 지원이 먼저라면 수정은 거절되고 기존 예산이 유지된다.
    const [applied, changed] = await Promise.all([
      freelancer.browser.post(path + '/applications').send(application),
      owner.browser.patch(path).send({ budget: 105000 }),
    ]);
    expect(applied.status).toBe(201);
    expect([200, 409]).toContain(changed.status);
    await owner.browser.patch(path).send({ budget: 160000 }).expect(409);
    const detail = await owner.browser.get(path).expect(200);
    expect(detail.body).toMatchObject({
      applicationCount: 1,
      budget: changed.status === 200 ? 105000 : input.budget,
    });
  });

  it('예약 시각 전에 지원을 막고 전환 작업이 지연돼도 목록과 상세, 지원이 같은 상태를 본다', async () => {
    const input = { ...projectInput(), startsAt: new Date(Date.now() + day * 2).toISOString() };
    const { id, path } = await createDraft(input);
    const published = await owner.browser.post(path + '/publish').expect(200);
    expect(published.body.status).toBe('SCHEDULED');
    await freelancer.browser
      .post(path + '/applications')
      .send(application)
      .expect(409);
    /** 모집 상태별로 목록을 요청해 예약 시간이 지난 공고가 올바른 분류에 표시되는지 확인한다. */
    const find = (status: string) =>
      request(app).get('/api/v1/projects').query({ status, search: input.title }).expect(200);
    expect((await find('SCHEDULED')).body.total).toBe(1);
    expect((await find('OPEN')).body.total).toBe(0);
    await fixtures((db) =>
      db.project.update({ where: { id }, data: { startsAt: new Date(Date.now() - 1000) } }),
    );
    expect((await find('SCHEDULED')).body.total).toBe(0);
    expect((await find('OPEN')).body.total).toBe(1);
    expect((await request(app).get(path).expect(200)).body.status).toBe('OPEN');
    await freelancer.browser
      .post(path + '/applications')
      .send(application)
      .expect(201);
    const detail = await request(app).get(path).expect(200);
    expect(detail.body.applicationCount).toBe(1);
    expect(detail.body).not.toHaveProperty('applications');
  });

  it('회원은 다른 사람의 공고를 북마크하고, 추천에는 기술과 희망 경력·예상 시간 대비 예산을 반영한다', async () => {
    const input = {
      ...projectInput(),
      skills: ['react', randomUUID()],
      minExperienceYears: 2,
      estimatedHours: 3,
    };
    const { id, path } = await createDraft(input);
    const other = await createDraft({ ...input, title: '다른 공고 ' + randomUUID() });
    await request(app)
      .get(path + '/related')
      .expect(404);
    await owner.browser.post(path + '/publish').expect(200);
    await owner.browser.post(other.path + '/publish').expect(200);
    await owner.browser.put('/api/v1/bookmarks/' + id).expect(403);
    await owner.browser.get('/api/v1/me/bookmarks').expect(200);
    const anotherMember = await register('CLIENT');
    await anotherMember.browser.put('/api/v1/bookmarks/' + id).expect(200);
    const saved = await anotherMember.browser.get('/api/v1/me/bookmarks').expect(200);
    expect(saved.body).toContainEqual(expect.objectContaining({ id }));
    const mine = await owner.browser.get('/api/v1/me/recommendations').expect(200);
    expect(mine.body).not.toContainEqual(expect.objectContaining({ id }));
    const related = await request(app)
      .get(path + '/related')
      .expect(200);
    expect(related.body).not.toContainEqual(expect.objectContaining({ id }));
    expect(related.body[0]).toMatchObject({
      id: other.id,
      recommendationReasons: ['같은 분야', '기술 2개 일치'],
    });
    /** 같은 회원의 개인 추천을 다시 읽어 기술이나 예산에 따른 노출 결과를 대조한다. */
    const recommendations = () => freelancer.browser.get('/api/v1/me/recommendations').expect(200);
    expect((await recommendations()).body).toContainEqual(
      expect.objectContaining({
        id,
        recommendationReasons: [
          '같은 분야',
          '기술 1개 일치',
          '경력 조건 충족',
          '예상 투입 시간 기준 단가 충족',
        ],
      }),
    );
    await freelancer.browser
      .post(path + '/applications')
      .send(application)
      .expect(201);
    expect((await recommendations()).body).not.toContainEqual(expect.objectContaining({ id }));
    expect((await freelancer.browser.get(other.path + '/related').expect(200)).body).not.toContainEqual(
      expect.objectContaining({ id }),
    );
  });

  it('동시 지원과 삭제에서는 한쪽만 성공한다', async () => {
    const { path } = await published();
    const [applied, deleted] = await Promise.all([
      freelancer.browser.post(path + '/applications').send(application),
      owner.browser.delete(path),
    ]);
    // 지원이 먼저라면 삭제가 거절된다. 삭제가 먼저라면 지원자는 이미 사라진 공고를 요청한 것으로 처리된다.
    expect([
      [201, 409],
      [404, 200],
    ]).toContainEqual([applied.status, deleted.status]);
  });
});
