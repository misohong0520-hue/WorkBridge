/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 실제 소켓 연결에서 비회원과 만료된 세션을 거절하고 해당 회원의 여러 탭에만 이벤트가 가는지 확인한다.
 */

import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { emitCreated, emitRead } from '../src/realtime/notification.socket.js';
import { disconnectSession, initSocket } from '../src/realtime/socket.js';

vi.mock('../src/config/env.js', () => ({ env: { FRONTEND_ORIGIN: 'http://localhost:3000' } }));
// isRestricted가 항상 false를 반환하게 해, 이용 제한과 별개로 로그인 상태와 접속 출처만 검사한다.
vi.mock('../src/middleware/admin.middleware.js', () => ({ isRestricted: async () => false }));
vi.mock('../src/lib/prisma.js', () => ({ prisma: {} }));
vi.mock('../src/lib/auth.js', () => ({
  auth: {
    api: {
      /** 요청 헤더에서 테스트용 세션을 찾아 로그인, 만료, 비회원 상황을 나눠 재현한다. */
      getSession: async ({ headers }: { headers: Headers }) => {
        const identity = headers.get('cookie')?.split('=')[1];
        if (!identity) return null;
        const [userId, sessionId] = identity.split('.');
        const duration = sessionId === 'expired' ? -1000 : 60_000;
        return {
          user: { id: userId },
          session: { id: sessionId, expiresAt: new Date(Date.now() + duration) },
        };
      },
    },
  },
}));

let sockets: ReturnType<typeof initSocket>;
let address: string;
const clients: Socket[] = [];

beforeEach(async () => {
  const http = createServer();
  sockets = initSocket(http);
  // 포트 0으로 요청하면 운영체제가 빈 번호를 골라 준다. 서버가 열린 뒤 실제 번호를 읽어 클라이언트가 접속한다.
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
  address = 'http://127.0.0.1:' + (http.address() as AddressInfo).port;
});

afterEach(async () => {
  // 다음 검사에 이전 탭의 연결이 남지 않도록 배열에서 전부 꺼내 연결을 끊고 서버도 닫는다.
  for (const client of clients.splice(0)) client.disconnect();
  await sockets.close();
});

/** 신원과 요청 출처를 지정해 클라이언트를 연결하고 구독과 연결 해제 검증에 사용한다. */
function open(identity: string, origin = 'http://localhost:3000') {
  const client = connect(address, {
    reconnection: false,
    forceNew: true,
    transports: ['websocket'],
    extraHeaders: { Origin: origin, Cookie: 'test=' + identity },
    auth: { userId: 'forged' },
  });
  clients.push(client);
  return new Promise<Socket>((resolve, reject) => {
    client.once('connect', () => resolve(client));
    client.once('connect_error', reject);
  });
}

describe('실시간 알림 연결', () => {
  it('세션이 없거나 만료됐거나 허용하지 않은 출처면 연결을 거절한다', async () => {
    await expect(open('')).rejects.toThrow();
    await expect(open('anna.expired')).rejects.toThrow();
    await expect(open('anna.ok', 'https://other.example')).rejects.toThrow();
  });

  it('서버가 검증한 수신자의 탭에만 ID를 알리고 로그아웃한 세션을 끊는다', async () => {
    const first = await open('anna.desktop');
    const second = await open('anna.mobile');
    const other = await open('bob.tablet');
    const onOther = vi.fn();
    other.onAny(onOther);
    // 두 탭의 수신 목록을 따로 기록해 각각 생성과 읽음 이벤트를 순서대로 받았는지 검사한다.
    const events = [first, second].map((client) => {
      const received = vi.fn();
      client.onAny(received);
      return received;
    });
    const notification = { recipientId: 'anna', id: 'new-message' };
    emitCreated([notification]);
    emitRead(notification);
    await vi.waitFor(() => {
      for (const received of events) {
        expect(received).toHaveBeenNthCalledWith(1, 'notification:created', { id: 'new-message' });
        expect(received).toHaveBeenNthCalledWith(2, 'notification:read', { id: 'new-message' });
      }
    });
    expect(onOther).not.toHaveBeenCalled();
    disconnectSession('desktop');
    await vi.waitFor(() => expect(first.connected).toBe(false));
    expect(second.connected).toBe(true);
    expect(other.connected).toBe(true);
  });
});
