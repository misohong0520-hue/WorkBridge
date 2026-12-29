/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 임시 PostgreSQL이 준비 완료를 기록하고 접속 설정이 일치할 때만 거래 검사에 주소를 넘긴다.
 */

import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, normalize, sep } from 'node:path';

/** 실행기가 만든 임시 폴더와 DB가 맞으면 접속 가능한 포트를 반환한다. 파일을 읽을 수 없을 때도 경로는 숨긴다. */
function readyDatabasePort(run: string) {
  try {
    const root = realpathSync.native('.');
    const scratch = realpathSync.native(tmpdir());
    // 임시 폴더 이름만 흉내 낸 경로를 거부한다. 시스템 임시 폴더 바로 아래에 있고 다른 위치로 연결되지 않아야 한다.
    if (
      scratch === root ||
      scratch.startsWith(root + sep) ||
      dirname(run) !== scratch ||
      !/^workbridge-trade-[a-zA-Z0-9]{6}$/.test(basename(run)) ||
      realpathSync.native(run) !== run
    )
      return;
    const data = join(run, 'pg');
    const marker = join(data, 'postmaster.pid');
    if (realpathSync.native(data) !== data || !lstatSync(marker).isFile()) return;
    // 서버가 시작·종료 중에도 위치와 포트는 남아 있다. 8번째 줄에 준비 완료가 기록된 뒤에만 연결한다.
    const [pid, location, started, port, , host, , status] = readFileSync(marker, 'utf8').split(/\r?\n/);
    if (
      status?.trimEnd() !== 'ready' ||
      !/^[1-9]\d*$/.test(pid) ||
      !/^[1-9]\d*$/.test(started) ||
      normalize(location) !== data ||
      host !== '127.0.0.1'
    )
      return;
    if (Number(port) >= 57000 && Number(port) < 65000) return port;
  } catch {
    // 실행기에서 폴더를 정리했거나 표시 파일이 아직 없으면 DB 확인에 실패한 것으로 처리한다.
    return;
  }
}

/** 역할별 접속 주소를 준비된 임시 DB와 대조하고, 실패할 때는 경로나 비밀번호 없이 같은 안내만 보낸다. */
export function tradeDatabaseUrl(role: 'app' | 'owner') {
  const run = process.env.WORKBRIDGE_TRADE_DIR;
  const url = URL.parse(
    (role === 'app' ? process.env.DATABASE_URL : process.env.MIGRATION_DATABASE_URL) ?? '',
  );
  if (
    !run ||
    !url ||
    url.hostname !== '127.0.0.1' ||
    url.port !== readyDatabasePort(run) ||
    url.protocol !== 'postgresql:' ||
    url.username !== 'workbridge_' + role ||
    !/^[a-f0-9]{64}$/.test(url.password) ||
    url.pathname !== '/workbridge_test' ||
    url.search ||
    url.hash
  )
    throw Error('전용 임시 workbridge_test 연결만 허용합니다.');
  return url.href;
}
