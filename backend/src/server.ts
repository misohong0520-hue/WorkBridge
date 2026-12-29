/*
 * backend/src는 HTTP 요청, 실시간 통신과 별도 실행기를 각각의 서비스에 연결한다.
 * API 서버의 시작점이다. DB 연결을 확인하고 Express와 Socket.IO를 같은 포트에서 열며 마감 작업을 시작한다.
 */

import { createServer } from 'node:http';

import { app } from './app.js';
import { env } from './config/env.js';
import { prisma } from './lib/prisma.js';
import { startDeadlineJob } from './modules/projects/project.route.js';
import { initSocket } from './realtime/socket.js';

// DB에 연결할 수 없는 상태에서 요청을 먼저 받지 않도록 실제 쿼리로 점검한다.
await prisma.$queryRaw`SELECT 1`;
const server = createServer(app);
const io = initSocket(server);
// 시작 함수가 돌려주는 값은 작업을 중단하는 함수다. 종료할 때 다시 호출할 수 있도록 보관한다.
const stopDeadlineJob = startDeadlineJob();
server.listen(env.PORT, '127.0.0.1', () => console.log('WorkBridge API http://localhost:' + env.PORT));

/** 종료 신호가 오면 새 마감 작업을 막고 소켓 서버와 DB 연결을 순서대로 닫는다. */
async function stop() {
  stopDeadlineJob();
  await io.close();
  await prisma.$disconnect();
}
// 서비스 관리자의 종료 요청과 개발 중 Ctrl+C 모두 같은 정리 순서를 거친다.
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
