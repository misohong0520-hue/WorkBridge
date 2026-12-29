/*
 * backend/src는 HTTP 요청, 실시간 통신과 별도 실행기를 각각의 서비스에 연결한다.
 * 운영용 Codex 실행기의 시작점이다. systemd가 전달한 소켓을 integrations/ai의 견적 서버에 연결한다.
 */

import { createPrivateWorker } from './integrations/ai/codex.worker.js';

// systemd가 권한을 설정해 넘긴 Unix 소켓만 사용한다. TCP 수신 포트는 열지 않는다.
if (process.env.LISTEN_PID !== String(process.pid) || process.env.LISTEN_FDS !== '1') {
  throw new Error('workbridge-codex.socket으로만 실행할 수 있습니다.');
}
const server = createPrivateWorker();
// 표준 입력·출력·오류가 0~2번을 사용한다. systemd에서 인계받은 첫 소켓은 3번이므로 이 번호로 연결을 받는다.
server.listen({ fd: 3 });
// 종료 요청을 받으면 새 분석 요청의 접수를 멈춘다.
process.once('SIGTERM', () => server.close());
