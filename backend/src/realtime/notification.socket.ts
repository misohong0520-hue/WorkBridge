/*
 * realtime은 로그인한 브라우저에 Socket.IO로 변경을 알려 화면이 최신 데이터를 다시 읽게 한다.
 * 알림과 대화가 바뀌면 해당 사용자에게만 식별자를 보내 원문을 다시 조회하게 한다.
 */

import type { Server } from 'socket.io';

export type NotificationEvent = { id: string; recipientId: string };

let server: Server | undefined;

/** 이벤트를 전송할 서버를 보관한다. 이전 서버가 늦게 종료돼도 새 연결을 지우지 않는다. */
export function bindNotificationServer(io: Server) {
  server = io;
  // 서버를 교체한 뒤 예전 서버의 종료 이벤트가 늦게 도착할 수 있어 등록한 객체와 여전히 같은지 비교한다.
  io.engine.once('close', () => {
    if (server === io) server = undefined;
  });
}

/** 검증된 사용자 ID로 여러 탭과 기기가 공유할 수신 그룹 이름을 만든다. */
export function userRoom(userId: string) {
  return 'user:' + userId;
}

/** 수신자 그룹에 알림 ID만 보낸다. 전송 실패 때문에 이미 저장된 거래가 실패로 표시되지 않게 한다. */
function publish(event: 'notification:created' | 'notification:read', entry: NotificationEvent) {
  try {
    server?.to(userRoom(entry.recipientId)).emit(event, { id: entry.id });
  } catch {
    // 저장이 끝난 거래를 되돌리거나 실패로 응답하지 않는다. 재연결 시 REST로 복구한다.
    console.warn('실시간 알림을 전송하지 못했습니다.');
  }
}

/** 서버가 확인한 두 계약 당사자의 수신 그룹에 계약 ID와 최신 순번을 보내 대화 또는 읽음 상태를 다시 조회하게 한다. */
export function emitChat(
  event: 'chat:changed' | 'chat:read',
  contract: { id: string; clientId: string; freelancerId: string },
  sequence: number,
) {
  try {
    server
      ?.to([userRoom(contract.clientId), userRoom(contract.freelancerId)])
      .emit(event, { contractId: contract.id, sequence });
  } catch {
    console.warn('대화 상태를 전송하지 못했습니다.');
  }
}

/** 계약 전 문의는 두 참여자의 기기에만 문의 번호와 순번을 알려 주고, 본문은 권한 검사 후 API에서 읽게 한다. */
export function emitInquiry(
  event: 'inquiry:changed' | 'inquiry:read',
  room: { id: string; hostId: string; memberId: string },
  sequence: number,
) {
  try {
    server
      ?.to([userRoom(room.hostId), userRoom(room.memberId)])
      .emit(event, { inquiryId: room.id, sequence });
  } catch {
    console.warn('문의 상태를 전송하지 못했습니다.');
  }
}

/** 저장된 알림 묶음을 수신자별로 나누어 각각 새 알림 이벤트로 보낸다. */
export function emitCreated(entries: NotificationEvent[]) {
  for (const entry of entries) publish('notification:created', entry);
}

/** 읽은 알림의 ID를 같은 회원의 다른 화면에도 전송해 미확인 상태를 동기화한다. */
export function emitRead(entry: NotificationEvent) {
  publish('notification:read', entry);
}
