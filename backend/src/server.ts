/*
 * backend/src는 HTTP 요청, 실시간 통신과 별도 실행기를 각각의 서비스에 연결한다.
 * DB와 API 포트가 준비되면 공고 작업을 시작한다. HTTP 요청과 마감 작업이 끝난 뒤 DB 연결을 닫는다.
 */

import { once } from 'node:events';
import { createServer } from 'node:http';

import { app } from './app.js';
import { env } from './config/env.js';
import { prisma } from './lib/prisma.js';
import { startDeadlineJob } from './modules/projects/project.route.js';
import { initSocket } from './realtime/socket.js';

/** 지정한 포트에 API와 실시간 통신을 열고 서버와 종료 함수를 돌려준다. 시작 실패 시 연결을 정리하고 실패한 단계만 알린다. */
export async function startServer(port = env.PORT) {
  const server = createServer(app);
  const io = initSocket(server);
  let stopDeadlineJob: ReturnType<typeof startDeadlineJob> | undefined;
  let stopping: Promise<void> | undefined;

  /** Socket.IO가 함께 쓰던 HTTP 서버도 닫는다. 처리 중인 요청과 예약 작업이 모두 DB를 사용하므로 연결은 마지막에 닫는다. */
  async function close() {
    try {
      await Promise.all([stopDeadlineJob?.(), io.close()]);
    } finally {
      await prisma.$disconnect();
    }
  }

  /** 종료 신호가 겹치면 이미 시작한 정리가 끝나길 함께 기다린다. */
  function stop() {
    return (stopping ??= close());
  }

  let step = 'DB 연결 확인';
  try {
    await prisma.$queryRaw`SELECT 1`;
    step = 'API 포트 열기';
    server.listen(port, '127.0.0.1');
    // listen 호출 직후에는 포트 충돌을 아직 알 수 없다. 실제 수신을 확인해야 이 서버가 공고를 변경해도 된다.
    await once(server, 'listening');
    step = '공고 예약 작업 등록';
    stopDeadlineJob = startDeadlineJob();
    return { server, stop };
  } catch {
    await stop();
    throw new Error('WorkBridge API 시작 실패 · ' + step);
  }
}

// 이 파일을 직접 실행할 때만 운영 포트와 종료 신호를 사용한다. 검사에서는 임시 포트를 지정한다.
if (import.meta.main) {
  const { server, stop } = await startServer();
  console.log('WorkBridge API http://localhost:' + env.PORT);

  /** 종료 중 오류가 나면 내부 접속 정보를 남기지 않고 실행 환경에 실패를 알린다. */
  function shutdown() {
    void stop().catch(() => {
      process.exitCode = 1;
      console.error('WorkBridge API 종료 중 연결을 정리하지 못했습니다.');
    });
  }

  // 시작 이후의 서버 오류도 종료 신호와 같은 순서로 정리한다.
  server.on('error', () => {
    process.exitCode = 1;
    console.error('WorkBridge API 서버 오류로 종료합니다.');
    shutdown();
  });
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}
