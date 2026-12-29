/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 설치 예제와 가짜 접속 주소만 사용해 로컬 실행 도구와 Prisma가 같은 DB의 서로 다른 계정을 쓰는지 확인한다.
 */

import { readFileSync } from 'node:fs';

import { parse } from 'dotenv';
import { afterEach, expect, it, vi } from 'vitest';

import { parseMarketSettings } from '../scripts/postgres.mjs';

// 검사 중에 이 PC의 .env를 읽거나 실제 PostgreSQL을 시작하지 않는다.
vi.mock('dotenv/config', () => ({}));
const example = readFileSync(new URL('../.env.example', import.meta.url), 'utf8')
  .replace('REPLACE_APP', 'a'.repeat(64))
  .replace('REPLACE_OWNER', 'b'.repeat(64))
  .replace('REPLACE_SECRET', 'c'.repeat(64));
const { DATABASE_URL: app, MIGRATION_DATABASE_URL: owner } = parse(example);

/** 매번 지정한 두 주소로만 Prisma 설정을 다시 읽는다. 설정을 읽는 단계에서는 DB에 접속하지 않는다. */
async function datasource(appUrl, ownerUrl) {
  vi.resetModules();
  vi.stubEnv('DATABASE_URL', appUrl);
  vi.stubEnv('MIGRATION_DATABASE_URL', ownerUrl);
  const config = await import('../prisma.config.ts');
  return config.default.datasource?.url;
}

// 가짜 접속 설정과 그 설정으로 불러온 모듈을 다른 검사에 남기지 않는다.
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it('설치 예제의 세 값을 채우면 로컬 도구가 두 계정을 구분하고 Prisma는 변경용 계정을 선택한다', async () => {
  expect(parseMarketSettings(example)).toEqual({ app: 'a'.repeat(64), owner: 'b'.repeat(64) });
  await expect(datasource(app, owner)).resolves.toBe(owner);
  await expect(datasource(undefined, owner)).resolves.toBe(owner);
});

it('잘못된 로컬 DB 주소로 시작을 거부할 때 오류 객체에 접속 원문을 남기지 않는다', () => {
  const invalid = example.replace(':55984/', ':wrong-port/');
  expect(() => parseMarketSettings(invalid)).toThrow(
    /^backend\/\.env의 로컬 마켓 DB 설정을 확인하세요\.$/,
  );
});

it.each([undefined, '', '   '])(
  '변경용 주소가 없으면 앱 연결을 Prisma에 넘기지 않는다 (%s)',
  async (url) => {
    await expect(datasource(app, url)).resolves.toBeUndefined();
  },
);

it('같은 계정이거나 호스트·포트·DB가 다르면 변경 전에 중단한다', async () => {
  // 비밀번호나 계정 표기가 달라도 실제 계정 이름이 같으면 거절해야 한다.
  const api = 'postgresql://app:sample@localhost/workbridge_test';
  const migration = 'postgresql://owner:dummy@localhost:5432/workbridge_test';
  await expect(datasource(api, migration)).resolves.toBe(migration);
  for (const target of [
    migration.replace('owner', '%61pp'),
    migration.replace('localhost', 'other.invalid'),
    migration.replace('5432', '5433'),
    migration.replace('workbridge_test', 'other'),
  ]) {
    await expect(datasource(api, target)).rejects.toThrow(
      /^DATABASE_URL과 MIGRATION_DATABASE_URL은 같은 DB의 서로 다른 계정이어야 합니다\.$/,
    );
  }
});

it('변경용 주소가 잘못됐거나 연결 옵션으로 대상이 달라질 수 있으면 접속 주소 없이 항목만 안내한다', async () => {
  for (const target of [
    app,
    owner.replace(':55984', ':bad'),
    owner + '?host=other.invalid',
    owner + '?user=app',
  ]) {
    await expect(datasource(app, target)).rejects.toThrow(
      /^MIGRATION_DATABASE_URL에 스키마 변경용 PostgreSQL 계정을 지정하세요\.$/,
    );
  }
});
