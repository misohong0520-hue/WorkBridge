/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 프로필과 이미지 저장을 실제 테스트 DB와 연결해 본인 수정 범위와 타인에게 보이는 정보를 검증한다.
 */

import { randomUUID } from 'node:crypto';

import express from 'express';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { localIntegrationUrl } from './test-owner.js';

// 실제 파일을 올리지 않고 업로드와 다운로드 결과를 따로 제어한다.
const storage = vi.hoisted(() => ({ upload: vi.fn(), download: vi.fn() }));
vi.mock('../src/integrations/s3/s3.client.js', () => storage);

vi.mock('../src/lib/auth.js', () => ({
  auth: {
    api: {
      /** 헤더에 지정한 회원으로 세션을 구성해 소유자와 다른 사용자의 응답을 대조한다. */
      getSession: async ({ headers }: { headers: Headers }) => {
        const id = headers.get('actor');
        return { response: id ? { user: { id, name: id } } : null, headers: new Headers() };
      },
    },
  },
}));

describe.runIf(process.env.WORKBRIDGE_INTEGRATION === '1')(
  '프리랜서 공개 검색과 포트폴리오 권한',
  () => {
    const app = express();
    const run = randomUUID();
    const client = randomUUID();
    const owner = randomUUID();
    const other = randomUUID();
    const ids = [client, owner, other];
    let db: typeof import('../src/lib/prisma.js');

    beforeAll(async () => {
      vi.stubEnv('DATABASE_URL', localIntegrationUrl());
      vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:4000');
      vi.stubEnv('FRONTEND_ORIGIN', 'http://localhost:3000');
      vi.stubEnv('BETTER_AUTH_SECRET', randomUUID() + randomUUID());
      db = await import('../src/lib/prisma.js');
      const { profileRouter } = await import('../src/modules/profile/profile.route.js');
      const { errorHandler } = await import('../src/middleware/error.middleware.js');
      app.use(express.json(), profileRouter, errorHandler);
      // 회원별로 DB에 현재 사용자 ID를 설정하고 프로필을 만든다. 검색할 때는 공통으로 붙인 run 값으로 이번 자료만 찾는다.
      for (const id of ids) {
        await db.withActor(id, (tx) =>
          tx.user.create({
            data: {
              id,
              email: id + '@example.org',
              name: id === owner ? 'A' : 'B',
              profile: {
                create: {
                  bio: run,
                  skills: ['React', run],
                  role: id === client ? 'CLIENT' : 'FREELANCER',
                },
              },
            },
          }),
        );
      }
    }, 30_000);

    afterAll(async () => {
      try {
        await db?.prisma.user.deleteMany({ where: { id: { in: ids } } });
      } finally {
        await db?.prisma.$disconnect();
        vi.unstubAllEnvs();
      }
    });

    it('비회원도 대소문자 구분 없이 프리랜서를 찾을 수 있고 개인정보와 의뢰인은 검색에서 제외한다', async () => {
      const query = { search: run.toUpperCase(), skill: 'react', pageSize: 1 };
      const first = await request(app).get('/freelancers').query(query).expect(200);
      expect(first.body).toEqual({
        total: 2,
        items: [
          {
            id: owner,
            name: 'A',
            image: null,
            bio: run,
            skills: ['React', run],
            portfolioCount: 0,
            reviewCount: 0,
            averageRating: null,
          },
        ],
      });
      const second = await request(app)
        .get('/freelancers')
        .query({ ...query, page: 2 })
        .expect(200);
      expect(second.body.items[0].id).toBe(other);
      await request(app).get('/freelancers').query({ page: -1 }).expect(400);
      await request(app)
        .get('/freelancers/' + client)
        .expect(404);
      await request(app)
        .get('/freelancers')
        .query({ ...query, search: run + '%' })
        .expect(200, { total: 0, items: [] });
    });

    it('공개 의뢰인 프로필은 역할에 맞는 필드와 평판을 제공하고 이메일은 노출하지 않는다', async () => {
      const { body } = await request(app)
        .get('/clients/' + client)
        .expect(200);
      expect(body).toMatchObject({
        id: client,
        reviewCount: 0,
        averageRating: null,
        reviewsReceived: [],
      });
      expect(body).not.toHaveProperty('email');
      expect(body.profile).not.toHaveProperty('portfolio');
      await request(app)
        .get('/clients/' + owner)
        .expect(404);
      await request(app)
        .patch('/me/profile')
        .set('actor', client)
        .send({ role: 'FREELANCER' })
        .expect(400);
      await request(app)
        .patch('/me/profile')
        .set('actor', client)
        .send({ hourlyRate: 50000 })
        .expect(200);
      await request(app)
        .get('/freelancers/' + client)
        .expect(404);
      await request(app)
        .patch('/me/profile')
        .set('actor', client)
        .send({ category: '개발' })
        .expect(200);
      const visible = await request(app)
        .get('/freelancers/' + client)
        .expect(200);
      expect(visible.body.profile.hourlyRate).toBe(50000);
      expect(visible.body.profile).not.toHaveProperty('companyName');
      expect(visible.body).not.toHaveProperty('email');
      await request(app).patch('/me/profile').set('actor', client).send({ category: null }).expect(200);
      await request(app)
        .get('/freelancers/' + client)
        .expect(404);
    });
    it('프로필 사진은 이미지 형식을 검사하고 공개 조회 시 저장소 키를 노출하지 않는다', async () => {
      const fields = { objectKey: 'portfolio/' + randomUUID(), contentType: 'image/png' };
      const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'blue' } })
        .png()
        .toBuffer();
      storage.upload.mockClear().mockResolvedValue({ fields, discard: vi.fn() });
      storage.download.mockResolvedValue('https://example.org/temporary');
      /** 같은 의뢰인의 이미지 등록 요청을 만들고 첨부 형식이나 저장 결과를 바꿔 검증한다. */
      const upload = () => request(app).post('/me/avatar').set('actor', client);
      await upload().attach('file', Buffer.from('%PDF-1.4\n%%EOF'), 'avatar.png').expect(400);
      await upload().attach('file', png.subarray(0, -28), 'avatar.png').expect(400);
      expect(storage.upload).not.toHaveBeenCalled();
      const result = await upload().attach('file', png, 'avatar.png').expect(200);
      expect(result.body.image).toContain('/api/v1/avatars/' + client + '?v=');
      expect(result.body).not.toHaveProperty('objectKey');
      await request(app)
        .get('/avatars/' + client)
        .expect(302);
      expect(storage.download).toHaveBeenCalledWith(fields.objectKey, 'portfolio', true);
      const replacement = { ...fields, objectKey: 'portfolio/' + randomUUID() };
      storage.upload.mockResolvedValue({ fields: replacement, discard: vi.fn() });
      const replaced = await upload().attach('file', png, 'replacement.png').expect(200);
      expect(replaced.body.image).not.toBe(result.body.image);
      await request(app)
        .get('/avatars/' + client)
        .expect(302);
      expect(storage.download).toHaveBeenLastCalledWith(replacement.objectKey, 'portfolio', true);
      storage.download.mockClear();
    });

    it('본인만 공개 범위를 바꿀 수 있고 공개 건수와 상세는 공개한 작업만 포함한다', async () => {
      const input = { title: '디자인 작업', url: 'https://example.org/design' };
      await request(app).post('/me/portfolio').send(input).expect(401);
      const saved = await request(app)
        .post('/me/portfolio')
        .set('actor', client)
        .send(input)
        .expect(201);
      expect(saved.body.isPublic).toBe(false);
      const result = await request(app)
        .post('/me/portfolio')
        .set('actor', owner)
        .field('title', input.title)
        .field('url', input.url)
        .field('isPublic', 'false')
        .expect(201);
      const path = '/me/portfolio/' + result.body.id;
      const before = await request(app)
        .get('/freelancers/' + owner)
        .expect(200);
      expect(before.body.profile.portfolio).toEqual([]);
      expect(before.body).not.toHaveProperty('email');
      await request(app).patch(path).set('actor', other).send({ isPublic: true }).expect(404);
      await request(app).patch(path).set('actor', owner).send({ isPublic: true }).expect(200);
      const listing = await request(app).get('/freelancers').query({ search: run }).expect(200);
      expect(listing.body.items[0].portfolioCount).toBe(1);
      const after = await request(app)
        .get('/freelancers/' + owner)
        .expect(200);
      expect(after.body.profile.portfolio).toEqual([{ ...result.body, isPublic: true }]);
      await request(app).patch(path).set('actor', owner).send({ isPublic: false }).expect(200);
      const hidden = await request(app)
        .get('/freelancers/' + owner)
        .expect(200);
      expect(hidden.body.profile.portfolio).toEqual([]);
    });

    it('비공개 첨부는 본인만 다운로드하고 공개 취소 후에는 새 주소를 발급하지 않는다', async () => {
      const fields = { objectKey: 'portfolio/' + randomUUID(), contentType: 'application/pdf' };
      storage.upload.mockResolvedValue({ fields, discard: vi.fn() });
      storage.download.mockResolvedValue('https://example.org/temporary');
      const item = await request(app)
        .post('/me/portfolio')
        .set('actor', owner)
        .field('title', '예약 화면')
        .attach('file', Buffer.from('%PDF-1.4\n%%EOF'), 'work.pdf')
        .expect(201);
      expect(item.body).toMatchObject({ isPublic: false, contentType: fields.contentType });
      expect(item.body).not.toHaveProperty('objectKey');
      const file = '/portfolio/' + item.body.id + '/file';
      const edit = '/me/portfolio/' + item.body.id;
      await request(app).get(file).expect(404);
      await request(app).get(file).set('actor', client).expect(404);
      await request(app).get(file).set('actor', other).expect(404);
      expect(storage.download).not.toHaveBeenCalled();
      await request(app).get(file).set('actor', owner).expect(302);
      expect(storage.download).toHaveBeenCalledWith(fields.objectKey);
      await request(app).patch(edit).set('actor', owner).send({ isPublic: true }).expect(200);
      await request(app).get(file).expect(302);
      await request(app).patch(edit).set('actor', owner).send({ isPublic: false }).expect(200);
      await request(app).get(file).expect(404);
      await request(app).get(file).set('actor', other).expect(404);
      expect(storage.download).toHaveBeenCalledTimes(2);
    });
  },
);
