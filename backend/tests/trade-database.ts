/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 테스트 실행기가 시작한 PostgreSQL과 현재 접속 설정이 일치할 때만 거래 검사에 연결을 허용한다.
 */

import { readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, sep } from 'node:path';

/**
 * 요청한 역할의 접속 URL과 실행기가 시작한 PostgreSQL의 실제 경로, 포트와 호스트를 대조한다.
 * 전용 임시 DB에 연결한다는 조건을 모두 만족할 때만 주소를 반환한다.
 */
export function tradeDatabaseUrl(role: 'app' | 'owner') {
  const root = realpathSync.native('.');
  const scratch = realpathSync.native(tmpdir());
  const run = process.env.WORKBRIDGE_TRADE_DIR;
  const url = URL.parse(
    (role === 'app' ? process.env.DATABASE_URL : process.env.MIGRATION_DATABASE_URL) ?? '',
  );
  /** 어떤 검사에서 중단해도 오류 문구에 접속 주소나 비밀번호를 포함하지 않는다. */
  const refuse = () => Error('전용 임시 workbridge_test 연결만 허용합니다.');
  // 임시 폴더 이름만 흉내 낸 경로를 거부한다. 시스템 임시 폴더 바로 아래에 있고 다른 위치로 연결되지 않아야 한다.
  if (
    !run ||
    !url ||
    scratch === root ||
    scratch.startsWith(root + sep) ||
    dirname(run) !== scratch ||
    !/^workbridge-trade-[a-zA-Z0-9]{6}$/.test(basename(run)) ||
    realpathSync.native(run) !== run
  )
    throw refuse();
  const data = join(run, 'pg');
  if (realpathSync.native(data) !== data) throw refuse();
  // 서버가 직접 쓴 postmaster.pid의 2·4·6번째 줄이 저장 위치, 포트, 접속 주소다. 아래에서 URL과 대조한다.
  const [, location, , port, , host] = readFileSync(join(data, 'postmaster.pid'), 'utf8').split(/\r?\n/);
  if (
    realpathSync.native(location) !== data ||
    host !== '127.0.0.1' ||
    url.hostname !== host ||
    url.port !== port ||
    Number(port) < 57000 ||
    Number(port) >= 65000 ||
    url.protocol !== 'postgresql:' ||
    url.username !== 'workbridge_' + role ||
    !/^[a-f0-9]{64}$/.test(url.password) ||
    url.pathname !== '/workbridge_test' ||
    url.search ||
    url.hash
  )
    throw refuse();
  return url.href;
}
