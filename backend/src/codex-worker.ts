/*
 * backend/src는 HTTP 요청, 실시간 통신과 별도 실행기를 각각의 서비스에 연결한다.
 * 운영용 Codex 실행기의 시작점이다. systemd가 전달한 소켓을 확인하고 종료할 때는 진행 중인 분석의 응답을 기다린다.
 */

import { once } from 'node:events';
import type { Server } from 'node:http';

import { createPrivateWorker } from './integrations/ai/codex.worker.js';

/** 현재 프로세스에 전달된 소켓 한 개를 받는다. TCP 포트가 넘어왔거나 인계에 실패하면 다른 주소로 재시도하지 않는다. */
export async function listenPrivateWorker(server: Server) {
  if (process.env.LISTEN_PID !== String(process.pid) || process.env.LISTEN_FDS !== '1')
    throw new Error('workbridge-codex.socket으로만 실행할 수 있습니다.');
  try {
    // 표준 입력·출력·오류가 0~2번을 사용한다. systemd에서 인계받은 첫 소켓은 3번이다.
    server.listen({ fd: 3 });
    await once(server, 'listening');
    // 인계받은 유닉스 소켓은 Node에 경로가 없어 null일 수 있다. 주소와 포트가 있는 TCP 소켓은 즉시 닫는다.
    const address = server.address();
    if (address !== null && typeof address !== 'string') throw new Error();
  } catch {
    if (server.listening) server.close();
    throw new Error('비공개 견적 소켓을 시작하지 못했습니다.');
  }
}

/** 새 연결을 닫고 이미 시작한 분석의 응답을 기다린다. 내부 클라이언트의 대기 시간이 지나면 남은 연결도 정리한다. */
export function stopPrivateWorker(server: Server) {
  if (!server.listening) return;
  // 본문을 다 보내지 않는 연결 때문에 종료가 계속 미뤄지지 않도록 한다.
  const deadline = setTimeout(() => server.closeAllConnections(), 54_000).unref();
  server.close(() => clearTimeout(deadline));
}

// 이 파일을 직접 실행할 때만 실제 소켓을 연다. 테스트에서는 로컬 서버로 같은 시작·종료 절차를 확인한다.
if (import.meta.main) {
  const server = createPrivateWorker();
  await listenPrivateWorker(server);
  // 실행 중 수신 오류가 나면 시스템 오류 원문을 남기지 않고 서비스 관리자에 실패를 알린다.
  server.on('error', () => {
    console.error('비공개 견적 소켓 오류로 실행기를 종료합니다.');
    process.exitCode = 1;
    stopPrivateWorker(server);
  });
  process.once('SIGTERM', () => stopPrivateWorker(server));
  process.once('SIGINT', () => stopPrivateWorker(server));
}
