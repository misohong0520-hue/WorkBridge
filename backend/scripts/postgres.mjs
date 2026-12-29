/*
 * backend/scripts는 개발 환경 준비와 반복 작업을 명령줄에서 실행할 수 있게 한다.
 * 비공개 설정과 저장 위치를 확인한 뒤 프로젝트 밖의 개발용 PostgreSQL을 시작하거나 안전하게 종료한다.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve, sep } from 'node:path';

import { parse } from 'dotenv';
import pg from 'pg';

const platform = process.platform === 'win32' ? 'windows' : process.platform;
const { initdb, pg_ctl } = await import('@embedded-postgres/' + platform + '-' + process.arch);

/** 운영체제별 사용자 데이터 기본 경로를 찾아 소스 폴더와 DB 파일을 분리한다. */
function userDataHome() {
  if (process.platform === 'win32')
    return process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local');
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Application Support');
  return process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share');
}

const home = userDataHome();
const base = resolve(home, 'WorkBridge', 'PostgreSQL');
const data = join(base, 'market');
const log = join(base, 'market.log');
const project = realpathSync.native(resolve(import.meta.dirname, '../..'));
if (!isAbsolute(home) || base === project || base.startsWith(project + sep))
  throw Error('PostgreSQL 저장 위치는 프로젝트 밖의 사용자 데이터 폴더여야 합니다.');
const local = '127.0.0.1';
const port = 55984;
const database = 'workbridge_market_full';
const options = { windowsHide: true, stdio: ['ignore', 'ignore', 'inherit'] };

/** 실제 디스크 경로가 예상 위치와 다르면 다른 폴더를 잘못 다루지 않도록 중단한다. */
function verifyPath(dir) {
  if (realpathSync.native(dir) !== dir) throw Error('로컬 DB 경로가 다른 폴더로 연결되어 있습니다.');
}

/** 환경 파일 내용을 받아 로컬 마켓 주소와 역할을 확인한다. 주소를 해석하지 못해도 비밀번호는 출력하지 않는다. */
export function parseMarketSettings(contents) {
  const config = parse(contents);
  /** 환경 변수의 접속 주소가 지정한 역할과 로컬 DB를 가리키는지 확인한 뒤 비밀번호만 꺼낸다. */
  function password(name, role) {
    // new URL은 주소 형식이 틀리면 오류에 입력 원문을 담을 수 있어 실패 시 null을 반환하는 방법을 쓴다.
    const url = URL.parse(config[name] ?? '');
    if (
      !url ||
      url.protocol !== 'postgresql:' ||
      url.host !== local + ':' + port ||
      url.pathname !== '/' + database ||
      url.username !== 'workbridge_' + role ||
      url.search ||
      url.hash ||
      !/^[a-f0-9]{64}$/.test(url.password)
    )
      throw Error('backend/.env의 로컬 마켓 DB 설정을 확인하세요.');
    return url.password;
  }
  if (!/^[a-f0-9]{64}$/.test(config.BETTER_AUTH_SECRET)) throw Error('개발용 인증 설정을 확인하세요.');
  return {
    owner: password('MIGRATION_DATABASE_URL', 'owner'),
    app: password('DATABASE_URL', 'app'),
  };
}

/** 데이터 경로와 버전을 검증하고 서버를 시작한다. 초기화를 명시한 경우에만 새 저장 공간을 만든다. */
function start(owner, initialize) {
  if (existsSync(join(project, '.local/market/pg'))) throw Error('기존 마켓 DB 폴더를 먼저 이전하세요.');
  if (!existsSync(data) && !initialize)
    throw Error(
      '로컬 마켓 DB를 찾지 못했습니다. 저장 위치를 확인하고 신규 설치에만 npm run setup을 사용하세요.',
    );
  mkdirSync(base, { recursive: true, mode: 0o700 });
  verifyPath(base);
  if (existsSync(log)) verifyPath(log);
  // 이미 데이터가 있으면 초기화를 건너뛴다. 새로 만들 때만 비밀번호를 임시 파일로 넘긴다.
  if (!existsSync(data)) {
    const pass = join(base, 'init-password');
    writeFileSync(pass, owner + '\n', { mode: 0o600, flag: 'wx' });
    try {
      execFileSync(
        initdb,
        [
          '-D',
          data,
          '--auth=scram-sha-256',
          '--username=workbridge_owner',
          '--pwfile=' + pass,
          '--locale=C',
          '--encoding=UTF8',
        ],
        options,
      );
    } finally {
      unlinkSync(pass);
    }
  }
  verifyPath(data);
  if (readFileSync(join(data, 'PG_VERSION'), 'utf8').trim() !== '17')
    throw Error('PostgreSQL 버전이 일치하지 않습니다.');
  // pg_ctl은 서버가 꺼져 있으면 status 명령을 실패로 끝낸다. 이때만 시작을 시도한다.
  try {
    execFileSync(pg_ctl, ['-D', data, 'status'], { ...options, stdio: 'ignore' });
  } catch {
    execFileSync(
      pg_ctl,
      [
        '-D',
        data,
        '-w',
        '-t',
        '40',
        'start',
        '-l',
        log,
        '-o',
        '-h ' + local + ' -p ' + port + ' -c timezone=UTC -c unix_socket_directories=',
      ],
      options,
    );
  }
}

/** 실제 서버 위치를 확인하고 로컬 DB 주소를 반환한다. 최초 설치에서만 누락된 DB와 접속 역할을 만든다. */
export async function localDatabase({ initialize = false } = {}) {
  const keys = parseMarketSettings(readFileSync(join(project, 'backend/.env')));
  start(keys.owner, initialize);
  const client = new pg.Client({
    host: local,
    port,
    database: 'postgres',
    user: 'workbridge_owner',
    password: keys.owner,
    connectionTimeoutMillis: 5000,
    ssl: false,
  });
  await client.connect();
  try {
    // 같은 포트를 다른 서버가 쓸 수 있으므로, 접속한 서버가 보고하는 데이터 폴더도 확인한다.
    const {
      rows: [db],
    } = await client.query(
      "SELECT current_setting('data_directory') AS dir,inet_server_addr() AS host,inet_server_port() AS port",
    );
    if (realpathSync.native(db.dir) !== data || db.host !== local || db.port !== port)
      throw Error('로컬 PostgreSQL 검증 실패');
    // 앱 계정은 DB가 행마다 적용하는 접근 규칙(RLS)을 건너뛸 수 없다.
    if (!(await client.query("SELECT FROM pg_roles WHERE rolname='workbridge_app'")).rowCount) {
      if (!initialize) throw Error('로컬 앱 계정이 없습니다.');
      await client.query(
        "CREATE ROLE workbridge_app LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '" + keys.app + "'",
      );
    }
    if (!(await client.query('SELECT FROM pg_database WHERE datname=$1', [database])).rowCount) {
      if (!initialize) throw Error('기존 마켓 DB를 찾지 못했습니다.');
      await client.query('CREATE DATABASE ' + database);
    }
  } finally {
    await client.end();
  }
  /** 확인을 마친 로컬 주소와 역할별 비밀번호로 Prisma 접속 주소를 만든다. */
  const connect = (role) =>
    'postgresql://workbridge_' + role + ':' + keys[role] + '@' + local + ':' + port + '/' + database;
  return { app: connect('app'), owner: connect('owner') };
}

/** 실행 중인 프로세스의 저장 경로, 포트, 호스트가 모두 일치할 때만 전용 서버를 종료한다. */
export function stopMarket() {
  if (!existsSync(data)) return;
  verifyPath(base);
  verifyPath(data);
  const pid = join(data, 'postmaster.pid');
  if (!existsSync(pid)) return;
  // PostgreSQL이 기록한 postmaster.pid에서 2·4·6번째 줄만 골라 이 앱의 서버인지 확인한다.
  const [, dir, , currentPort, , host] = readFileSync(pid, 'utf8').split(/\r?\n/);
  if (realpathSync.native(dir) !== data || currentPort !== String(port) || host !== local)
    throw Error('로컬 DB가 아닙니다.');
  execFileSync(pg_ctl, ['-D', data, '-w', 'stop', '-m', 'fast'], options);
}

// setup.mjs가 함수를 가져올 때는 실행하지 않고, 이 파일을 직접 호출할 때만 명령을 해석한다.
if (import.meta.main) {
  if (process.argv[2] === 'stop') stopMarket();
  else if (process.argv[2] === 'start') {
    await localDatabase();
    console.log('WorkBridge PostgreSQL ' + local + ':' + port + '/' + database);
  } else throw Error('start 또는 stop을 지정하세요.');
}
