/*
 * backend/scripts는 개발 환경 준비와 반복 작업을 명령줄에서 실행할 수 있게 한다.
 * 최초 설치에 필요한 환경 파일과 로컬 DB 구조를 준비한다. 회원과 공고는 앱에서 직접 등록한다.
 */

import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { devNull } from 'node:os';
import { resolve } from 'node:path';

import { localDatabase } from './postgres.mjs';

const root = resolve(import.meta.dirname, '../..');
process.chdir(root);

/** 폴더별 예제에서 누락된 환경 파일만 만들고, 백엔드에는 기존 로컬 인증 정보를 우선 적용한다. */
function configure(folder) {
  const target = folder + '/.env';
  if (existsSync(target)) return;
  let content = readFileSync(target + '.example', 'utf8');
  if (folder === 'backend') {
    // 기존 설치에서 쓰던 앱·DB 소유자 비밀번호와 세션 인증 키가 있으면 그대로 가져온다.
    const legacy = '.local/market/local.json';
    /** 처음 설치할 때 독립적으로 사용할 32바이트 난수를 16진수 문자열로 만든다. */
    const key = () => randomBytes(32).toString('hex');
    const keys = existsSync(legacy)
      ? JSON.parse(readFileSync(legacy, 'utf8'))
      : { app: key(), owner: key(), auth: key() };
    if (![keys.app, keys.owner, keys.auth].every((value) => /^[a-f0-9]{64}$/.test(value)))
      throw Error('기존 마켓 인증 설정을 확인하세요.');
    content = content
      .replace('REPLACE_APP', keys.app)
      .replace('REPLACE_OWNER', keys.owner)
      .replace('REPLACE_SECRET', keys.auth);
  }
  // 다른 실행이 먼저 .env를 만들었어도 wx 옵션 때문에 기존 파일을 덮어쓰지 않는다.
  writeFileSync(target, content, { mode: 0o600, flag: 'wx' });
}

/** 로컬 서버에서 확인한 주소만 Prisma에 넘긴다. 외부 DB 설정이나 Google 로그인 키는 전달하지 않는다. */
function prepareSchema(db) {
  const system = Object.fromEntries(
    Object.entries(process.env).filter(([name]) =>
      /^(path|pathext|systemroot|windir|comspec|tmp|temp|tmpdir|home|userprofile|appdata|localappdata|lang|lc_all|term|shell|number_of_processors|processor_architecture)$/i.test(
        name,
      ),
    ),
  );
  const cli = resolve(root, 'node_modules/prisma/build/index.js');
  const options = { cwd: resolve(root, 'backend'), stdio: 'inherit', windowsHide: true };
  const env = { ...system, DOTENV_CONFIG_PATH: devNull, CHECKPOINT_DISABLE: '1', DATABASE_URL: db.app };

  execFileSync(process.execPath, [cli, 'generate'], { ...options, env });
  // 소유자 권한은 아직 반영하지 않은 구조 변경을 적용할 때만 사용한다.
  execFileSync(process.execPath, [cli, 'migrate', 'deploy'], {
    ...options,
    env: { ...env, MIGRATION_DATABASE_URL: db.owner },
  });
}

configure('frontend');
configure('backend');
prepareSchema(await localDatabase({ initialize: true }));
