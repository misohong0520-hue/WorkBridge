/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 가상 결제사의 외부 연결 차단과 임시 DB의 경로·기동 상태·포트 검증을 시험해 검사 대상이 바뀌지 않게 한다.
 */

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, expect, it, vi } from 'vitest';

import { tradeDatabaseUrl } from './trade-database.js';
import { createTradeGateway } from './trade-gateway.js';

// 임시 접속 정보가 다음 검사나 실제 격리 DB를 쓰는 검사에 남지 않게 한다.
afterEach(() => {
  vi.unstubAllEnvs();
});

it('가상 결제사는 허용 목록 밖의 요청을 네트워크로 전달하지 않는다', async () => {
  const gateway = createTradeGateway();
  await expect(gateway.fetch('https://blocked.invalid/')).rejects.toThrow('예상하지 않은');
  expect(gateway.unexpected).toHaveLength(1);
  expect(gateway.calls).toHaveLength(0);
});

it('시스템 임시 폴더 바로 아래에 있는 실행기 전용 경로만 허용한다', () => {
  const scratch = realpathSync.native(tmpdir());
  const name = 'workbridge-trade-Ab1234';
  vi.stubEnv(
    'DATABASE_URL',
    `postgresql://workbridge_app:${'a'.repeat(64)}@127.0.0.1:58001/workbridge_test`,
  );
  for (const run of [
    join(process.cwd(), '.local', 'trade-Ab1234'),
    join(scratch, 'trade-Ab1234'),
    join(scratch, name + 'x'),
    join(scratch, 'nested', name),
  ]) {
    vi.stubEnv('WORKBRIDGE_TRADE_DIR', run);
    expect(() => tradeDatabaseUrl('app')).toThrow('전용 임시');
  }
});

it('임시 DB의 실행 표시 파일이 없거나 손상됐거나 준비 중이면 경로를 드러내지 않고 거부한다', () => {
  // 실제 PostgreSQL을 시작하지 않고 이번 검사 전용 폴더에 서버가 기록하는 파일만 흉내 낸다.
  const run = mkdtempSync(join(realpathSync.native(tmpdir()), 'workbridge-trade-'));
  const data = join(run, 'pg');
  const marker = join(data, 'postmaster.pid');
  const database = `postgresql://workbridge_app:${'a'.repeat(64)}@127.0.0.1:58001/workbridge_test`;
  vi.stubEnv('WORKBRIDGE_TRADE_DIR', run);
  vi.stubEnv('DATABASE_URL', database);
  /** 모든 거부 사유가 내부 경로나 접속 주소 없이 같은 안내로 전달되는지 확인한다. */
  function expectRefusal() {
    expect(() => tradeDatabaseUrl('app')).toThrow(/^전용 임시 workbridge_test 연결만 허용합니다\.$/);
  }
  try {
    // 실행기가 만든 폴더만 남아 있거나 DB 폴더에 표시 파일이 없으면 둘 다 연결을 막아야 한다.
    expectRefusal();
    mkdirSync(data);
    expectRefusal();
    const lines = ['123', data, '1700000000', '58001', '', '127.0.0.1', '', 'ready   '];
    // 파일 일부만 기록된 경우와 시작·종료 중인 경우에는 경로와 포트가 맞아도 아직 접속할 수 없다.
    for (const contents of [
      lines.slice(0, 1),
      lines.slice(0, 6),
      lines.with(0, ''),
      lines.with(1, run),
      lines.with(2, ''),
      lines.with(3, '58002'),
      lines.with(5, '0.0.0.0'),
      lines.with(7, 'starting'),
      lines.with(7, 'stopping'),
    ]) {
      writeFileSync(marker, contents.join('\n'));
      expectRefusal();
    }
    writeFileSync(marker, lines.join('\r\n'));
    expect(tradeDatabaseUrl('app')).toBe(database);
  } finally {
    // 직접 만든 파일과 비어 있는 폴더만 정리한다.
    if (existsSync(marker)) unlinkSync(marker);
    if (existsSync(data)) rmdirSync(data);
    rmdirSync(run);
  }
});

it.runIf(process.env.WORKBRIDGE_TRADE_DIR !== undefined)(
  '실행 포트·주소·DB·역할·연결 옵션 중 하나라도 다르면 DB 접속 전에 거부한다',
  () => {
    const good = tradeDatabaseUrl('app');
    // 매번 정상 주소를 새로 복사해 한 항목만 바꾼다. 앞선 잘못된 설정 때문에 다음 검사도 통과하는 일을 막는다.
    for (const changes of [
      { port: '5432' },
      { port: '5433' },
      { hostname: 'db.invalid' },
      { pathname: '/workbridge' },
      { username: 'workbridge_owner' },
      { search: '?host=db.invalid' },
      { hash: '#extra' },
    ]) {
      const mutated = new URL(good);
      Object.assign(mutated, changes);
      vi.stubEnv('DATABASE_URL', mutated.href);
      expect(() => tradeDatabaseUrl('app')).toThrow('전용 임시');
    }
    vi.stubEnv('DATABASE_URL', good);
    vi.stubEnv('WORKBRIDGE_TRADE_DIR', process.cwd());
    expect(() => tradeDatabaseUrl('app')).toThrow('전용 임시');
  },
);
