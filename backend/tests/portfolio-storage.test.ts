/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * S3 호출과 DB 접근을 대체해 이미지 손상과 용량 검사, 등록 실패 시 정리, 접근 확인 후 서명 주소 발급을 검사한다.
 */

import { randomUUID } from 'node:crypto';

import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import express from 'express';
import sharp from 'sharp';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { env } from '../src/config/env.js';
import { download, upload } from '../src/integrations/s3/s3.client.js';
import { AppError, errorHandler } from '../src/middleware/error.middleware.js';
import { profileRouter } from '../src/modules/profile/profile.route.js';

// 저장소 호출과 DB 쓰기를 각각 관찰해 실패 지점별로 실행된 작업을 확인한다.
const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  find: vi.fn(),
  send: vi.fn(),
  sign: vi.fn(),
}));

vi.mock('../src/config/env.js', () => ({
  env: { NODE_ENV: 'production', AWS_REGION: 'ap-northeast-2' },
}));
vi.mock('@aws-sdk/client-s3', async (original) => ({
  ...(await original<typeof import('@aws-sdk/client-s3')>()),
  S3Client: class {
    send = mocks.send;
  },
}));
vi.mock('@aws-sdk/s3-request-presigner', () => ({ getSignedUrl: mocks.sign }));
vi.mock('../src/lib/prisma.js', () => ({
  /** 검사에 필요한 DB 메서드만 갖춘 객체로 서비스의 사용자별 작업을 실행한다. */
  withActor: async (_id: string, run: (tx: unknown) => Promise<unknown>) =>
    run({
      // 이용 제한 조회(findUnique)는 null을 돌려준다. 그래야 작업물의 공개 여부와 소유권에 따른 차이만 확인할 수 있다.
      memberRestriction: { findUnique: async () => null },
      portfolioItem: { create: mocks.create, findFirst: mocks.find },
    }),
  prisma: {
    profile: {
      /** 로그인만 한 회원과 첫 활동을 등록한 회원을 구분한다. */
      findUnique: async ({ where }: { where: { userId: string } }) =>
        where.userId === 'onboarding' ? null : { role: 'FREELANCER' },
    },
    portfolioItem: { create: mocks.create, findFirst: mocks.find },
  },
}));
vi.mock('../src/lib/auth.js', () => ({
  auth: {
    api: {
      /** 요청 헤더에 따라 소유자, 다른 회원, 비회원의 세션을 만들어 같은 작업물의 접근 결과를 비교한다. */
      getSession: async ({ headers }: { headers: Headers }) => {
        const id = headers.get('actor');
        return { response: id ? { user: { id } } : null, headers: new Headers() };
      },
    },
  },
}));

const app = express().use(express.json(), profileRouter, errorHandler);
const bucket = 'test-workbridge';
const pdf = Buffer.from('%PDF-1.4\n%%EOF');
const limit = 5 * 1024 * 1024;
const filePath = '/portfolio/example/file';
const objectKey = 'portfolio/' + randomUUID();
const signedUrl = 'https://example.org/download';

/** 작업물 소유자와 제목을 고정한 등록 요청을 만들어 첨부할 파일 조건만 바꾸어 검사한다. */
function form() {
  return request(app).post('/me/portfolio').set('actor', 'owner').field('title', '예약 디자인');
}

beforeEach(() => {
  env.S3_BUCKET = bucket;
  // 각 검사에서 기본 동작은 성공으로 되돌린다. 실패를 재현해야 하는 요청에만 별도의 오류 응답을 지정한다.
  mocks.send.mockReset().mockResolvedValue({});
  mocks.sign.mockReset().mockResolvedValue(signedUrl);
  mocks.create.mockReset().mockResolvedValue({ id: 'example' });
  mocks.find.mockReset().mockResolvedValue({ objectKey, contentType: 'application/pdf' });
});

it('비공개 채팅은 기존 허용 경로 안에서 포트폴리오와 서로 다른 파일만 연다', async () => {
  const stored = await upload({ body: pdf, contentType: 'application/pdf', extension: 'pdf' }, 'chat');
  const key = stored.fields.objectKey;
  expect(key).toMatch(/^portfolio\/chat\/[a-f0-9-]{36}$/);
  expect(mocks.send.mock.calls[0][0].input.Key).toBe(key);
  await expect(download(key, 'portfolio')).rejects.toMatchObject({ status: 404 });
  await expect(download(objectKey, 'chat')).rejects.toMatchObject({ status: 404 });
  expect(mocks.send).toHaveBeenCalledTimes(1);
  await expect(download(key, 'chat')).resolves.toBe(signedUrl);
  expect(mocks.sign.mock.calls[0][1].input.Key).toBe(key);
  await stored.discard();
  expect(mocks.send.mock.calls.at(-1)?.[0].input.Key).toBe(key);
});

describe('포트폴리오 업로드', () => {
  it('첫 활동을 등록하지 않은 회원은 사진과 작업물을 올릴 때 저장소에 접근하기 전에 거절한다', async () => {
    const image = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'blue' } })
      .png()
      .toBuffer();
    await request(app)
      .post('/me/avatar')
      .set('actor', 'onboarding')
      .attach('file', image, 'photo.png')
      .expect(403);
    await form().set('actor', 'onboarding').attach('file', image, 'work.png').expect(403);
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it.each(['png', 'jpeg', 'webp'] as const)(
    '%s 형식의 앞부분이 정상이어도 이미지가 잘렸으면 거절하고 온전한 파일은 그대로 저장한다',
    async (format) => {
      const image = await sharp({
        create: { width: 64, height: 64, channels: 3, background: '#006699' },
      })
        .toFormat(format)
        .toBuffer();
      // 형식을 알려 주는 앞부분은 남겨 둬서 실제로 사진을 읽어 봐야 손상을 알 수 있게 한다.
      const name = 'work.' + format;
      const broken = await form().attach('file', image.subarray(0, -28), name).expect(400);
      expect(broken.body.code).toBe('BAD_FILE');
      expect(mocks.send).not.toHaveBeenCalled();
      expect(mocks.create).not.toHaveBeenCalled();
      await form().attach('file', image, name).expect(201);
      expect(mocks.send.mock.calls[0][0].input.Body).toEqual(image);
    },
  );

  it('정확히 5 MiB는 업로드하고 원래 파일명 대신 전용 경로와 임의 ID를 사용한다', async () => {
    // 용량 제한과 파일 형식 검사를 분리하기 위해 정확히 한도만큼 공간을 준비하고 맨 앞에 PDF 데이터를 복사한다.
    const file = Buffer.alloc(limit);
    pdf.copy(file);
    await form().attach('file', file, '작업물.pdf').expect(201);
    const command = mocks.send.mock.calls[0][0];
    expect(command).toBeInstanceOf(PutObjectCommand);
    expect(command.input).toMatchObject({
      Bucket: bucket,
      Key: expect.stringMatching(/^portfolio\/[a-f0-9-]{36}$/),
      ContentType: 'application/pdf',
      ContentDisposition: 'attachment; filename="portfolio.pdf"',
      CacheControl: 'private, no-store',
      IfNoneMatch: '*',
    });
    expect(command.input.Body.length).toBe(limit);
    expect(command.input).not.toHaveProperty('ACL');
    expect(mocks.create.mock.calls[0][0].data).toEqual({
      userId: 'owner',
      title: '예약 디자인',
      isPublic: false,
      objectKey: command.input.Key,
      contentType: 'application/pdf',
    });
  });

  it('5 MiB보다 1바이트라도 크거나 빈 파일, 형식 불일치, 다중 첨부는 저장하지 않는다', async () => {
    const large = Buffer.alloc(limit + 1);
    pdf.copy(large);
    await form().attach('file', large, 'large.pdf').expect(400);
    await form().attach('file', Buffer.alloc(0), 'empty.pdf').expect(400);
    await form().attach('file', Buffer.from('example'), 'fake.png').expect(400);
    await form().attach('file', pdf, 'wrong.png').expect(400);
    await form().attach('file', pdf, 'a.pdf').attach('file', pdf, 'b.pdf').expect(400);
    await form().field('url', 'https://example.org').attach('file', pdf, 'a.pdf').expect(400);
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it('파일 저장 실패 시 DB에 기록하지 않고 오류 원문을 숨긴다', async () => {
    mocks.send.mockRejectedValueOnce(new Error('sample-internal-error'));
    const result = await form().attach('file', pdf, 'work.pdf').expect(503);
    expect(result.body.code).toBe('STORAGE_UNAVAILABLE');
    expect(result.text).not.toContain('sample-internal-error');
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });

  it('DB에 등록하지 못하면 방금 업로드한 객체만 삭제한다', async () => {
    mocks.create.mockRejectedValueOnce(new AppError(409, '저장 실패'));
    await form().attach('file', pdf, 'work.pdf').expect(409);
    // DB에서 저장을 취소해도 S3 파일은 그대로 남는다. 업로드와 삭제에 같은 저장 경로를 썼는지 확인한다.
    const [[put], [remove]] = mocks.send.mock.calls;
    expect(remove).toBeInstanceOf(DeleteObjectCommand);
    expect(remove.input).toEqual({ Bucket: bucket, Key: put.input.Key });
    expect(mocks.send).toHaveBeenCalledTimes(2);
  });

  it('운영에서 버킷이 없으면 첨부만 거부하고 링크 등록은 유지한다', async () => {
    env.S3_BUCKET = undefined;
    await form().attach('file', pdf, 'work.pdf').expect(503);
    await form().field('url', 'https://example.org').expect(201);
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.send).not.toHaveBeenCalled();
  });
});

describe('포트폴리오 다운로드', () => {
  it('본인 또는 공개 조건을 확인한 객체에만 90초짜리 조회 주소를 발급한다', async () => {
    const response = await request(app).get(filePath).set('actor', 'owner').expect(302);
    expect(mocks.find.mock.calls[0][0].where).toEqual({
      id: 'example',
      OR: [{ isPublic: true }, { userId: 'owner' }],
    });
    // Head는 파일 정보만 확인한다. 그때 확인한 파일과 실제 내려받을 주소를 만드는 Get의 대상이 같아야 한다.
    const [[head]] = mocks.send.mock.calls;
    const [[, get, expiry]] = mocks.sign.mock.calls;
    expect(head).toBeInstanceOf(HeadObjectCommand);
    expect(head.input).toEqual({ Bucket: bucket, Key: objectKey });
    expect(get).toBeInstanceOf(GetObjectCommand);
    expect(get.input).toEqual(head.input);
    expect(expiry).toEqual({ expiresIn: 90 });
    expect(response.headers.location).toBe(signedUrl);
  });

  it('비허용 항목, 링크, 전용 경로 밖의 키를 S3에서 조회하지 않는다', async () => {
    mocks.find.mockResolvedValueOnce(null).mockResolvedValueOnce({ objectKey: null });
    await request(app).get(filePath).expect(404);
    expect(mocks.find.mock.calls[0][0].where).toEqual({ id: 'example', isPublic: true });
    await request(app).get(filePath).set('actor', 'owner').expect(404);
    for (const key of [randomUUID(), 'other/' + randomUUID(), 'portfolio/../' + randomUUID()]) {
      mocks.find.mockResolvedValueOnce({ objectKey: key });
      await request(app).get(filePath).set('actor', 'owner').expect(404);
    }
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.sign).not.toHaveBeenCalled();
  });

  it('객체 조회 실패와 일시적인 저장소 장애를 구분하고 주소를 발급하지 않는다', async () => {
    mocks.send.mockRejectedValueOnce(Object.assign(new Error(), { name: 'NotFound' }));
    await request(app).get(filePath).expect(404);
    mocks.send.mockRejectedValueOnce(new Error('AccessDenied'));
    await request(app).get(filePath).expect(503);
    expect(mocks.sign).not.toHaveBeenCalled();
  });
});
