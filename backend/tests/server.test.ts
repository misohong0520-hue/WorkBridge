/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 임시 포트에서 실제 HTTP 서버와 Socket.IO를 열고 DB 응답을 늦춰 시작 실패와 종료 순서를 확인한다.
 */

import { once } from 'node:events';
import { createServer } from 'node:http';
import { setImmediate } from 'node:timers/promises';

import request from 'supertest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { startDeadlineJob } from '../src/modules/projects/project.close.js';
import { startServer } from '../src/server.js';

// 개발 설정과 DB를 읽지 않고 서버의 연결 확인, 공고 조회와 연결 종료 시점만 기록한다.
const db = vi.hoisted(() => ({ query: vi.fn(), due: vi.fn(), disconnect: vi.fn() }));
vi.mock('../src/config/env.js', () => ({
  env: { NODE_ENV: 'test', FRONTEND_ORIGIN: 'http://localhost:3000', ALLOW_MOCK_PAYMENTS: false },
}));
vi.mock('../src/lib/auth.js', () => ({ auth: { handler: vi.fn() }, googleEnabled: false }));
vi.mock('../src/lib/prisma.js', () => ({
  prisma: { $queryRaw: db.query, project: { findMany: db.due }, $disconnect: db.disconnect },
  withActor: vi.fn(),
}));

// 공고 조회에 필요한 DB 시각을 돌려주되 실제 마감 대상은 만들지 않는다.
beforeEach(() => {
  vi.resetAllMocks();
  db.query.mockResolvedValue([{ now: new Date() }]);
  db.due.mockResolvedValue([]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('시작 전 DB 점검이 실패하면 원문을 숨기고 공고를 조회하지 않는다', async () => {
  db.query.mockRejectedValueOnce(new Error('private-database-detail'));
  await expect(startServer(0)).rejects.toThrow(/^WorkBridge API 시작 실패 · DB 연결 확인$/);
  expect(db.due).not.toHaveBeenCalled();
  expect(db.disconnect).toHaveBeenCalledOnce();
});

it('다른 서버가 포트를 쓰고 있으면 연결 점검만 하고 예약 게시와 마감을 시작하지 않는다', async () => {
  const blocker = createServer().listen(0, '127.0.0.1');
  await once(blocker, 'listening');
  try {
    const address = blocker.address();
    if (!address || typeof address === 'string') throw Error('임시 포트가 필요합니다.');
    await expect(startServer(address.port)).rejects.toThrow('API 포트 열기');
    expect(db.query).toHaveBeenCalledOnce();
    expect(db.due).not.toHaveBeenCalled();
    expect(db.disconnect).toHaveBeenCalledOnce();
  } finally {
    blocker.close();
  }
});

it('종료 요청이 겹쳐도 진행 중인 공고 조회가 끝난 뒤에만 DB 연결을 한 번 닫는다', async () => {
  // 서버가 수신을 멈춘 뒤에도 공고 조회가 진행 중인 상황을 만든다.
  let finish!: () => void;
  db.due.mockReturnValueOnce(new Promise((resolve) => (finish = () => resolve([]))));
  const { server, stop } = await startServer(0);
  try {
    await vi.waitFor(() => expect(db.due).toHaveBeenCalledOnce());
    const closed = once(server, 'close');
    const stopping = stop();
    expect(stop()).toBe(stopping);
    await closed;
    await setImmediate();
    expect(db.disconnect).not.toHaveBeenCalled();
  } finally {
    finish();
    await stop();
  }
  expect(db.disconnect).toHaveBeenCalledOnce();
});

it('종료 전에 받은 상태 확인 요청은 응답을 보낼 때까지 DB를 쓸 수 있다', async () => {
  const { server, stop } = await startServer(0);
  let finish!: () => void;
  try {
    // 최초 공고 조회가 끝나면 다음 쿼리는 상태 확인용이다. 해당 응답이 올 때까지 연결을 유지한다.
    await vi.waitFor(() => expect(db.due).toHaveBeenCalledOnce());
    db.query.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));
    const health = request(server).get('/api/v1/health').expect(200).then();
    await vi.waitFor(() => expect(finish).toBeDefined());
    const stopping = stop();
    await setImmediate();
    expect(server.listening).toBe(false);
    expect(db.disconnect).not.toHaveBeenCalled();
    finish();
    await Promise.all([health, stopping]);
  } finally {
    finish?.();
    await stop();
  }
  expect(db.disconnect).toHaveBeenCalledOnce();
});

it('첫 조회 중에는 매분 작업이 겹치지 않고 조회 실패 후 다음 주기에 재시도한다', async () => {
  vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
  // 첫 조회를 1분 넘게 붙잡은 뒤 실패시켜 두 번째 예약 시각부터 다시 조회하는지 확인한다.
  let fail!: (error: Error) => void;
  db.due.mockReturnValueOnce(new Promise((_resolve, reject) => (fail = reject)));
  const stop = startDeadlineJob();
  try {
    await vi.advanceTimersByTimeAsync(61_000);
    expect(db.due).toHaveBeenCalledOnce();
    fail(new Error('private-database-detail'));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(warning).toHaveBeenCalledExactlyOnceWith('마감 공고를 조회하지 못했습니다.');
    expect(db.due).toHaveBeenCalledTimes(2);
  } finally {
    fail(new Error());
    await stop();
  }
  await vi.advanceTimersByTimeAsync(60_000);
  expect(db.due).toHaveBeenCalledTimes(2);
});
