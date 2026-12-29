/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 가상 결제사의 외부 연결 차단과 임시 DB의 경로·포트 검증을 시험해 검사 대상이 다른 환경으로 바뀌지 않게 한다.
 */

import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, expect, it, vi } from 'vitest';

import { tradeDatabaseUrl } from './trade-database.js';
import { createTradeGateway } from './trade-gateway.js';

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
