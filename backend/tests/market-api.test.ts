/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * DB와 인증을 대체한 Express 요청으로 지원 처리, 접근 제한과 커밋 이후의 알림 순서를 검사한다.
 */

import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { errorHandler } from '../src/middleware/error.middleware.js';
import { marketRouter } from '../src/modules/projects/project.route.js';
import { emitCreated, emitRead } from '../src/realtime/notification.socket.js';

// 트랜잭션이 호출할 API를 대체해 변경된 행과 알림 전송 순서를 비교할 수 있게 한다.
const tx = vi.hoisted(() => ({
  // findUnique가 null을 반환하면 이용 제한 기록이 없는 회원이다. 여기서는 지원 처리 규칙만 검사한다.
  memberRestriction: { findUnique: async () => null },
  $queryRaw: vi.fn(),
  project: { findUnique: vi.fn(), update: vi.fn() },
  application: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
    updateManyAndReturn: vi.fn(),
  },
  contract: { create: vi.fn() },
  notification: { createMany: vi.fn(), updateMany: vi.fn(), findFirst: vi.fn() },
}));
// DB 저장이 끝난 시점을 표시해 알림 전송보다 먼저 호출되는지 비교한다.
const commit = vi.hoisted(() => vi.fn());

vi.mock('../src/lib/prisma.js', () => ({
  prisma: {
    profile: {
      /** 회원 ID에 따라 다른 프로필을 돌려주어 의뢰인과 프리랜서의 요청을 구분한다. */
      findUnique: async ({ where }: { where: { userId: string } }) => ({
        role: where.userId === 'C' ? 'FREELANCER' : 'CLIENT',
      }),
    },
  },
  /** 주어진 작업이 성공한 뒤에만 커밋을 기록해 실제 트랜잭션의 완료 순서를 재현한다. */
  withActor: async (_userId: string, operation: (client: typeof tx) => Promise<unknown>) => {
    const result = await operation(tx);
    await commit();
    return result;
  },
}));
vi.mock('../src/lib/auth.js', () => ({
  auth: {
    api: {
      /** 검사 전용 헤더로 로그인 상태를 구성한다. 헤더를 생략하면 비회원으로 처리한다. */
      getSession: async ({ headers }: { headers: Headers }) => {
        const id = headers.get('actor');
        return { response: id ? { user: { id, name: id } } : null, headers: new Headers() };
      },
    },
  },
}));
vi.mock('../src/realtime/notification.socket.js', () => ({ emitCreated: vi.fn(), emitRead: vi.fn() }));

const app = express();
app.use(express.json(), marketRouter, errorHandler);

const selectionPath = '/applications/ac/accept';
const project = {
  id: 'p',
  ownerId: 'A',
  title: '검색 기능',
  status: 'OPEN',
  deadline: new Date('2028-03-20'),
};

beforeEach(() => {
  vi.resetAllMocks();
  // 같은 시각과 대기자 목록에서 출발한다. C를 수락하면 나머지 대기자 D가 자동 거절되는 상황이다.
  tx.$queryRaw.mockResolvedValue([{ now: new Date('2028-03-19') }]);
  tx.project.findUnique.mockResolvedValue(project);
  tx.application.findUnique.mockResolvedValue({ projectId: 'p' });
  tx.application.findFirst.mockResolvedValue({ id: 'ac', freelancerId: 'C', status: 'PENDING' });
  tx.application.updateManyAndReturn.mockResolvedValue([{ id: 'ad', freelancerId: 'D' }]);
  tx.contract.create.mockResolvedValue({ id: 'contract' });
});

describe('지원자 선정 API', () => {
  it('비회원, 역할이 다른 계정, 소유자가 아닌 계정의 선정을 차단한다', async () => {
    await request(app).post(selectionPath).expect(401);
    await request(app).post(selectionPath).set('actor', 'C').expect(403);
    await request(app).post(selectionPath).set('actor', 'B').expect(403);
    expect(tx.application.update).not.toHaveBeenCalled();
    expect(emitCreated).not.toHaveBeenCalled();
  });

  it('대기 중 마감되었거나 이미 처리된 지원서는 409를 반환한다', async () => {
    tx.$queryRaw.mockResolvedValueOnce([]).mockResolvedValueOnce([{ now: project.deadline }]);
    await request(app).post(selectionPath).set('actor', 'A').expect(409);
    tx.application.findFirst.mockResolvedValueOnce({ id: 'ac', status: 'REJECTED' });
    await request(app).post(selectionPath).set('actor', 'A').expect(409);
    expect(tx.contract.create).not.toHaveBeenCalled();
  });

  it('수락과 나머지 대기자 자동 거절 후 계약을 만들고 커밋하면 양쪽에 알린다', async () => {
    await request(app).post(selectionPath).set('actor', 'A').expect(200, { contractId: 'contract' });
    expect(tx.application.update).toHaveBeenCalledWith({
      where: { id: 'ac' },
      data: { status: 'ACCEPTED' },
    });
    expect(tx.application.updateManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { projectId: 'p', status: 'PENDING' },
        data: expect.objectContaining({ status: 'REJECTED' }),
      }),
    );
    expect(tx.contract.create).toHaveBeenCalledWith({
      data: { projectId: 'p', applicationId: 'ac', clientId: 'A', freelancerId: 'C' },
    });
    const [accepted, rejected] = tx.notification.createMany.mock.calls[0][0].data;
    expect(accepted).toMatchObject({
      recipientId: 'C',
      type: 'APPLICATION_ACCEPTED',
      link: '/contracts/contract',
    });
    expect(rejected).toMatchObject({ recipientId: 'D', type: 'APPLICATION_REJECTED' });
    expect(commit).toHaveBeenCalledBefore(vi.mocked(emitCreated));
    expect(emitCreated).toHaveBeenCalledWith([
      { recipientId: 'C', id: accepted.id },
      { recipientId: 'D', id: rejected.id },
    ]);
  });

  it('커밋이 실패하면 선정 알림을 외부로 보내지 않는다', async () => {
    const error = Object.assign(new Error('rollback'), { status: 400 });
    commit.mockRejectedValueOnce(error);
    await request(app).post(selectionPath).set('actor', 'A').expect(400);
    expect(emitCreated).not.toHaveBeenCalled();
  });
});

describe('알림 읽음 처리', () => {
  it('남의 알림을 바꾸거나 알림 존재 여부를 알 수 없다', async () => {
    tx.notification.updateMany.mockResolvedValue({ count: 0 });
    tx.notification.findFirst.mockResolvedValue(null);
    await request(app).patch('/notifications/n1/read').set('actor', 'B').expect(404);
    expect(tx.notification.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'n1', recipientId: 'B', readAt: null },
      }),
    );
    expect(emitRead).not.toHaveBeenCalled();
  });

  it('읽음을 반복 요청해도 다른 탭에는 한 번만 전송한다', async () => {
    tx.notification.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValue({ count: 0 });
    tx.notification.findFirst.mockResolvedValue({ id: 'n1', readAt: '2028-03-19' });
    await request(app).patch('/notifications/n1/read').set('actor', 'C').expect(200);
    await request(app).patch('/notifications/n1/read').set('actor', 'C').expect(200);
    expect(emitRead).toHaveBeenCalledExactlyOnceWith({ id: 'n1', recipientId: 'C' });
  });
});
