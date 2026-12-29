/*
 * realtime은 로그인한 브라우저에 Socket.IO로 변경을 알려 화면이 최신 데이터를 다시 읽게 한다.
 * HTTP 서버에 소켓을 연결하고 인증을 시작한 순간부터 연결이 끊길 때까지 세션의 폐기와 만료를 확인한다.
 */

import type { Server as HttpServer } from 'node:http';

import { fromNodeHeaders } from 'better-auth/node';
import { Server, type Socket } from 'socket.io';

import { env } from '../config/env.js';
import { auth } from '../lib/auth.js';
import { prisma } from '../lib/prisma.js';
import { isRestricted } from '../middleware/admin.middleware.js';
import { bindNotificationServer, userRoom } from './notification.socket.js';

const SESSION_CHECK_INTERVAL = 30_000;
// 아직 수신 그룹에 들어가지 않은 연결에는 그룹 종료 요청이 닿지 않는다.
// 쿠키 조회 전부터 각 연결이 기다리는 동안 폐기된 세션 번호만 잠시 기억한다.
const pendingRevocations = new Map<Socket, Set<string>>();
let io: Server | undefined;

type Identity = { userId: string; sessionId: string; expiresAt: Date };

/** 로그아웃이나 이용 제한으로 폐기된 세션은 인증 중이면 입장을 막고 이미 접속했다면 연결을 끊는다. */
export function disconnectSession(sessionId: string) {
  for (const revoked of pendingRevocations.values()) revoked.add(sessionId);
  io?.in('session:' + sessionId).disconnectSockets(true);
}

/** 쿠키로 세션을 조회하고 만료와 이용 제한을 확인한 뒤 서버가 확인한 사용자 정보를 소켓에 기록한다. */
async function authenticate(socket: Socket, next: (error?: Error) => void) {
  const revoked = new Set<string>();
  pendingRevocations.set(socket, revoked);
  // 인증 중 탭을 닫으면 Socket.IO의 연결 완료나 종료 처리가 실행되지 않으므로 통신 종료 때도 정리한다.
  socket.conn.once('close', () => pendingRevocations.delete(socket));
  try {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(socket.request.headers),
      // 소켓에 연결하기만 해도 로그인 기간이 늘어나지 않도록 세션의 현재 상태만 확인한다.
      query: { disableRefresh: true },
    });
    if (
      !session ||
      (await isRestricted(session.user.id)) ||
      revoked.has(session.session.id) ||
      session.session.expiresAt.getTime() <= Date.now()
    ) {
      pendingRevocations.delete(socket);
      return next(new Error('로그인이 필요합니다.'));
    }
    socket.data.identity = {
      userId: session.user.id,
      sessionId: session.session.id,
      expiresAt: session.session.expiresAt,
    } satisfies Identity;
    next();
  } catch {
    pendingRevocations.delete(socket);
    next(new Error('세션을 확인할 수 없습니다.'));
  }
}

/** 연결 중에도 세션을 주기적으로 확인하고 연결이 종료되면 예약된 검사를 취소한다. */
function watchSession(socket: Socket, identity: Identity) {
  let timer: NodeJS.Timeout;
  /** 만료까지 남은 시간과 정기 확인 간격 중 짧은 쪽을 선택한다. 이미 만료됐으면 즉시 연결을 끊는다. */
  const schedule = (expiresAt: Date) => {
    const remaining = expiresAt.getTime() - Date.now();
    if (remaining <= 0) return socket.disconnect(true);
    timer = setTimeout(refresh, Math.min(remaining, SESSION_CHECK_INTERVAL));
    // 다음 검사만 남아 있는 경우 이 타이머 때문에 종료 중인 서버가 계속 살아 있지 않도록 한다.
    timer.unref();
  };
  /** DB에서 같은 사용자와 세션을 다시 확인한다. 권한이 없거나 조회가 실패하면 연결을 종료한다. */
  async function refresh() {
    try {
      const current = await prisma.session.findFirst({
        where: { id: identity.sessionId, userId: identity.userId },
        select: { expiresAt: true },
      });
      if (!current || (await isRestricted(identity.userId))) return socket.disconnect(true);
      // DB 응답을 기다리는 사이에 사용자가 탭을 닫았을 수 있다. 연결이 남아 있을 때만 다음 검사를 예약한다.
      if (socket.connected) schedule(current.expiresAt);
    } catch {
      socket.disconnect(true);
    }
  }
  schedule(identity.expiresAt);
  socket.once('disconnect', () => clearTimeout(timer));
}

/** 허용 출처와 인증 검사를 등록하고 사용자별 수신 그룹과 세션별 종료 그룹에 소켓을 참여시킨다. */
export function initSocket(server: HttpServer) {
  const sockets = new Server(server, {
    cors: { origin: env.FRONTEND_ORIGIN, credentials: true },
    /** 요청의 출처가 화면 주소와 일치하는지 확인하고 출처가 생략된 경우에는 교차 사이트 요청을 걸러낸다. */
    allowRequest(request, done) {
      // 동일 출처의 폴링 GET에는 Origin 헤더가 없을 수 있다.
      const origin = request.headers.origin;
      const allowed = origin
        ? origin === env.FRONTEND_ORIGIN
        : request.headers['sec-fetch-site'] !== 'cross-site';
      done(null, allowed);
    },
  });
  io = sockets;
  bindNotificationServer(sockets);
  sockets.use(authenticate);
  // 인증을 통과한 연결만 여기까지 온다. 브라우저가 임의로 지정한 회원 ID로 수신 그룹에 참여할 수 없다.
  sockets.on('connection', (socket) => {
    const identity: Identity = socket.data.identity;
    // 인증 통과와 연결 완료 사이에도 로그아웃할 수 있다. 수신 그룹에 넣기 직전까지 확인한다.
    const revoked = pendingRevocations.get(socket);
    pendingRevocations.delete(socket);
    if (!revoked || revoked.has(identity.sessionId) || identity.expiresAt.getTime() <= Date.now()) {
      socket.disconnect(true);
      return;
    }
    // 회원 그룹은 여러 기기에 알림을 보낼 때, 세션 그룹은 특정 로그인만 종료할 때 쓴다.
    void socket.join([userRoom(identity.userId), 'session:' + identity.sessionId]);
    watchSession(socket, identity);
  });
  return sockets;
}
