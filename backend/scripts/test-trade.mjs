/*
 * backend/scripts는 개발 환경 준비와 반복 작업을 명령줄에서 실행할 수 있게 한다.
 * 임시 PostgreSQL에서 앱 계정의 행별 접근 제한을 확인하고 거래 또는 화면 테스트를 실행한 뒤 정리한다.
 */

import { execFileSync } from 'node:child_process';
import { randomBytes, randomInt } from 'node:crypto';
import { existsSync, mkdtempSync, realpathSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join, sep } from 'node:path';

import pg from 'pg';

// DB 주소는 개발용 .env에서 가져오지 않는다. 매 실행마다 임시 폴더에 별도의 PostgreSQL 서버를 만든다.
const root = realpathSync.native(join(import.meta.dirname, '../..'));
const scratch = realpathSync.native(tmpdir());
if (scratch === root || scratch.startsWith(root + sep))
  throw Error('거래 테스트에는 프로젝트 밖의 시스템 임시 폴더가 필요합니다.');
const codexLive = process.argv[2] === '--codex-live';
const marketUI = process.argv[2] === '--market-ui';
const marketAPI = process.argv[2] === '--market';
const ui = process.argv[2] === '--ui' || marketUI;
const platform = process.platform === 'win32' ? 'windows' : process.platform;
const { initdb, pg_ctl } = await import('@embedded-postgres/' + platform + '-' + process.arch);
const local = '127.0.0.1';

/** 테스트 실행마다 새로운 DB와 인증 비밀값을 만들 때 쓰는 난수 생성기다. */
const key = () => randomBytes(32).toString('hex');
const owner = key();
const app = key();
// 개발 PC의 DB 주소나 결제 키가 테스트에 유입되지 않도록 시스템 변수만 골라 새 환경을 구성한다.
const system = Object.fromEntries(
  Object.entries(process.env).filter(([k]) =>
    /^(path|pathext|systemroot|windir|comspec|tmp|temp|tmpdir|home|userprofile|appdata|localappdata|lang|lc_all|term|shell|number_of_processors|processor_architecture)$/i.test(
      k,
    ),
  ),
);
const options = { cwd: root, env: system, windowsHide: true, stdio: 'inherit' };

/** 로컬에서 임시로 포트를 열어 사용 가능 여부를 확인하고 제한 횟수 안에 찾지 못하면 중단한다. */
async function availablePort() {
  for (let attempt = 0; attempt < 10; attempt++) {
    const port = randomInt(57000, 65000);
    const server = createServer();
    // 열기 실패는 false, 열었다가 닫는 데 성공하면 true다. 이 시점에는 포트를 예약하지 않는다.
    const free = await new Promise((done) => {
      server.once('error', () => done(false));
      server.listen(port, local, () => server.close(() => done(true)));
    });
    if (free) return port;
  }
  throw Error('로컬 테스트용 PostgreSQL 포트를 확보하지 못했습니다.');
}
const port = await availablePort();
const run = mkdtempSync(join(scratch, 'workbridge-trade-'));
const data = join(run, 'pg');
const password = join(run, 'init-password');

/** 이번 실행에 할당한 포트와 역할로 임시 DB 전용 접속 주소를 만든다. */
const connect = (role, value) =>
  `postgresql://workbridge_${role}:${value}@${local}:${port}/workbridge_test`;
const env = {
  ...system,
  ...(ui && process.env.E2E_USE_BUILD === '1' && { E2E_USE_BUILD: '1' }),
  // 드라이버의 폐기 예정 동작이 다시 사용되면 테스트를 실패시킨다.
  NODE_OPTIONS: '--throw-deprecation',
  // dotenv가 개발용 .env를 자동으로 읽지 않도록 새 임시 폴더의 존재하지 않는 파일을 지정한다.
  DOTENV_CONFIG_PATH: join(run, 'no-env'),
  WORKBRIDGE_TRADE_DIR: run,
  WORKBRIDGE_INTEGRATION: '1',
  WORKBRIDGE_CODEX_LIVE: codexLive ? '1' : '0',
  DATABASE_URL: connect('app', app),
  MIGRATION_DATABASE_URL: connect('owner', owner),
  BETTER_AUTH_URL: 'http://localhost:4000',
  FRONTEND_ORIGIN: 'http://localhost:3000',
  BETTER_AUTH_SECRET: key(),
  // 자동 검사에서는 실제 Codex를 호출하지 않는다. 실제 로그인 검사는 별도 명령에서만 허용한다.
  AI_PROVIDER: 'disabled',
  GOOGLE_CLIENT_ID: '',
  GOOGLE_CLIENT_SECRET: '',
  AWS_EC2_METADATA_DISABLED: 'true',
  S3_BUCKET: '',
  TOSS_CLIENT_KEY: '',
  TOSS_SECRET_KEY: '',
  ALLOW_MOCK_PAYMENTS: 'false',
  PRISMA_HIDE_UPDATE_MESSAGE: '1',
  CHECKPOINT_DISABLE: '1',
  npm_config_offline: 'true',
  NEXT_TELEMETRY_DISABLED: '1',
};

/** 임시 데이터 디렉터리를 지정해 PostgreSQL 제어 명령을 실행한다. */
function cluster(...args) {
  execFileSync(pg_ctl, ['-D', data, '-w', '-t', '30', ...args], options);
}

/** 실제 서버가 이번 테스트의 임시 경로를 사용하는지 확인한 뒤 DB와 권한이 제한된 앱 계정을 만든다. */
async function provision() {
  const client = new pg.Client({
    host: local,
    port,
    database: 'postgres',
    user: 'workbridge_owner',
    password: owner,
    connectionTimeoutMillis: 4000,
  });
  await client.connect();
  try {
    // 포트를 검사한 뒤 다른 서버가 먼저 쓸 수도 있다. 계정을 만들기 전에 실제 저장 경로까지 대조한다.
    const {
      rows: [db],
    } = await client.query(
      "SELECT current_setting('data_directory') AS dir, inet_server_addr() AS host, inet_server_port() AS port",
    );
    if (
      realpathSync.native(db.dir) !== realpathSync.native(data) ||
      db.host !== local ||
      db.port !== port
    )
      throw Error('임시 클러스터가 일치하지 않습니다.');
    // 소유자는 테이블을 준비하고, 요청을 처리하는 앱은 행별 접근 정책(RLS)이 적용되는 별도 계정으로 접속한다.
    await client.query(`CREATE ROLE workbridge_app LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${app}'`);
    await client.query('CREATE DATABASE workbridge_test');
  } finally {
    await client.end();
  }
}

/** 지정한 작업 폴더와 격리된 환경에서 도구를 실행하고 실패를 호출자에게 전파한다. */
function cli(path, args, cwd = root, extra = {}) {
  execFileSync(process.execPath, [join(root, 'node_modules', path), ...args], {
    ...options,
    cwd,
    env: { ...env, ...extra },
  });
}

/** 구조만 적용한 임시 DB에 회원이나 거래가 이미 들어 있다면 테스트용 자료를 만들기 전에 중단한다. */
async function checkEmptyMarket() {
  // 일반 앱 계정은 접근 권한 때문에 기존 행을 못 볼 수 있어 실행기가 만든 임시 소유자로 확인한다.
  const client = new pg.Client({ connectionString: env.MIGRATION_DATABASE_URL });
  await client.connect();
  try {
    const result = await client.query(`
      SELECT EXISTS (SELECT FROM users) OR EXISTS (SELECT FROM accounts)
          OR EXISTS (SELECT FROM profiles) OR EXISTS (SELECT FROM projects)
          OR EXISTS (SELECT FROM contracts) AS populated
    `);
    if (result.rows[0].populated) throw Error('빈 마켓에서 시작해야 합니다.');
    console.log('초기 DB 검증 완료 · 회원, 로그인 연결, 프로필, 공고, 계약 0건');
  } finally {
    await client.end();
  }
}

/** 마이그레이션 결과를 앱 계정으로 집계한다. 업무 테이블에서 행별 접근 제한이 작동하지 않으면 검사를 중단한다. */
async function checkRowSecurity() {
  const client = new pg.Client({ connectionString: env.DATABASE_URL });
  await client.connect();
  try {
    // 소유자는 정책을 우회할 수 있어 실제 요청에 쓰는 계정에서 적용 여부를 확인한다.
    const { rows } = await client.query(`
      SELECT relname, row_security_active(oid) AS active,
        (SELECT count(*)::int FROM pg_policy WHERE polrelid = t.oid) AS policies,
        (SELECT count(*)::int FROM pg_constraint WHERE conrelid = t.oid AND contype = 'f') AS refs
      FROM pg_class t WHERE relnamespace = 'public'::regnamespace
        AND relkind IN ('r', 'p') AND relname <> '_prisma_migrations'
      ORDER BY relname`);
    // Better Auth가 직접 관리하는 네 테이블만 업무 정책 적용 대상에서 제외한다.
    const auth = new Set(['users', 'sessions', 'accounts', 'verifications']);
    const missing = rows.filter((table) => !auth.has(table.relname) && !table.active);
    if (missing.length)
      throw Error('앱 계정에 RLS가 적용되지 않습니다. ' + missing.map((t) => t.relname).join(', '));
    const active = rows.filter((table) => table.active).length;
    const policies = rows.reduce((sum, table) => sum + table.policies, 0);
    const refs = rows.reduce((sum, table) => sum + table.refs, 0);
    console.log(
      `앱 계정 확인 · 테이블 ${rows.length}개 · 외래 키 ${refs}개 · RLS ${active}개 · 정책 ${policies}개`,
    );
  } finally {
    await client.end();
  }
}

/** 스키마 준비 후 실행 옵션에 맞게 거래 API, 마켓, 브라우저 또는 외부 연동 검사를 선택한다. */
async function runTests() {
  const backend = join(root, 'backend');
  const prisma = 'prisma/build/index.js';
  if (!existsSync(join(backend, 'src/generated/prisma/client.ts'))) cli(prisma, ['generate'], backend);
  cli(prisma, ['migrate', 'deploy'], backend);
  await checkEmptyMarket();
  await checkRowSecurity();
  if (codexLive) {
    cli('vitest/vitest.mjs', ['run', 'backend/tests/codex-live.test.ts'], root, { NODE_ENV: 'test' });
    return;
  }
  if (marketAPI) {
    cli(
      'vitest/vitest.mjs',
      ['run', '--maxWorkers=1', '--reporter=verbose', 'backend/tests/market-demo.test.ts'],
      root,
      { NODE_ENV: 'test', WORKBRIDGE_MARKET_API: '1' },
    );
    return;
  }
  if (ui) {
    const marketEnv = marketUI
      ? { WORKBRIDGE_MARKET_UI: '1', WORKBRIDGE_MARKET_TEST_PASSWORD: key() }
      : {};
    // 마켓 화면 검사는 로그인할 계정과 공고를 먼저 만들고 같은 임시 비밀번호를 브라우저 테스트에 전달한다.
    if (marketUI)
      cli('tsx/dist/cli.mjs', ['backend/tests/market-browser.ts'], root, {
        ...marketEnv,
        NODE_ENV: 'test',
      });
    // 검사 파일은 Playwright 설정에서 마켓 준비 여부에 따라 고른다.
    cli('@playwright/test/cli.js', ['test', '--output', join(run, 'browser-results')], root, {
      ...marketEnv,
      WORKBRIDGE_E2E: '1',
      NEXT_PUBLIC_API_URL: 'http://localhost:4101',
      API_INTERNAL_URL: 'http://127.0.0.1:4101',
    });
  } else {
    // 여러 파일이 같은 임시 DB를 공유하므로 한 번에 한 테스트 파일만 실행한다.
    cli(
      'vitest/vitest.mjs',
      [
        'run',
        '--maxWorkers=1',
        '--reporter=verbose',
        'backend/tests/legacy-migration.test.mjs',
        'backend/tests/chat-integration.test.ts',
        'backend/tests/inquiry-integration.test.ts',
        'backend/tests/metrics-integration.test.ts',
        'backend/tests/moderation-integration.test.ts',
        'backend/tests/profile-integration.test.ts',
        'backend/tests/market-integration.test.ts',
        'backend/tests/project-protection-integration.test.ts',
        'backend/tests/reputation-integration.test.ts',
        'backend/tests/trade-flow.test.ts',
        'backend/tests/invitations-integration.test.ts',
        'backend/tests/trade-isolation.test.ts',
        'backend/tests/google-oauth-integration.test.ts',
        'backend/tests/local-google.test.ts',
        'backend/tests/commerce-integration.test.ts',
      ],
      root,
      { NODE_ENV: 'test' },
    );
  }
}

/** 임시 경로가 맞고 서버가 중지된 경우에만 삭제한다. 확인이 안 되면 원인 조사에 필요한 파일을 남긴다. */
function cleanRun() {
  const target = realpathSync.native(run);
  // 임시 폴더의 위치와 이름이 다르거나 서버의 실행 표시 파일이 남아 있으면 재귀 삭제를 막는다.
  if (
    target !== run ||
    dirname(target) !== realpathSync.native(scratch) ||
    !/^workbridge-trade-[a-zA-Z0-9]{6}$/.test(basename(target)) ||
    existsSync(join(data, 'postmaster.pid'))
  )
    throw Error('임시 경로 또는 PostgreSQL 종료 상태를 확인할 수 없어 파일을 보존했습니다.');
  rmSync(target, { recursive: true, maxRetries: 5, retryDelay: 300 });
  console.log('이번 실행의 임시 PostgreSQL과 테스트 데이터를 정리했습니다.');
}

try {
  writeFileSync(password, owner + '\n', { mode: 0o600, flag: 'wx' });
  try {
    execFileSync(
      initdb,
      [
        '-D',
        data,
        '--auth=scram-sha-256',
        '--username=workbridge_owner',
        '--pwfile=' + password,
        '--locale=C',
        '--encoding=UTF8',
        '--no-sync',
      ],
      { ...options, stdio: ['ignore', 'ignore', 'inherit'] },
    );
  } finally {
    // 초기화가 실패하더라도 임시 비밀번호 파일은 남기지 않는다.
    unlinkSync(password);
  }
  cluster(
    'start',
    '-l',
    join(run, 'postgres.log'),
    '-o',
    '-h ' + local + ' -p ' + port + ' -c timezone=UTC -c unix_socket_directories=',
  );
  try {
    await provision();
    console.log('격리된 PostgreSQL ' + local + ':' + port + '/workbridge_test');
    await runTests();
  } finally {
    // 테스트 실패 시에도 서버를 먼저 종료해야 아래 정리 단계가 파일을 안전하게 삭제할 수 있다.
    cluster('stop', '-m', 'fast');
  }
} finally {
  cleanRun();
}
