/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 과거 거래와 문의 기능을 추가하기 직전의 로그인 연결·프로필·계약 대화가 그대로 남는지 검사한다.
 */

import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';

import pg from 'pg';
import { expect, it } from 'vitest';

import { tradeDatabaseUrl } from './trade-database.ts';

const sample = `
 INSERT INTO users(id,name,email,updated_at) VALUES ('A','client','qa-only@workbridge.test',now()),('B','worker','worker@workbridge.test',now());
 INSERT INTO projects(id,owner_id,title,description,category,budget,duration,deadline,status,updated_at)
 SELECT 'p'||i,'A','Synthetic','isolation-check','dev',1000+i,10,now(),'COMPLETED',now() FROM generate_series(1,11) i;
 INSERT INTO applications(id,project_id,freelancer_id,amount,duration,message,status,updated_at) SELECT 'a'||id,id,'B',budget,10,'qa','ACCEPTED',now() FROM projects;
 INSERT INTO contracts(id,project_id,application_id,client_id,freelancer_id,status,amount,duration,terms,updated_at,completed_at)
 SELECT 'c'||id,id,'a'||id,'A','B','COMPLETED',budget,10,'unit test',now(),now() FROM projects;
 INSERT INTO payments(id,order_id,payment_key,contract_id,provider,status,amount,updated_at,held_at)
 SELECT 'm'||id,'order_'||id,'key_'||id,id,'MOCK','RELEASED',amount,now(),now() FROM contracts;
 INSERT INTO settlements(id,contract_id,payment_id,amount) SELECT 's'||id,contract_id,id,amount FROM payments;
 INSERT INTO deliveries(id,contract_id,author_id,message) SELECT 'd'||id,id,'B','complete' FROM contracts;
 INSERT INTO reviews(id,contract_id,author_id,target_id,rating,comment) SELECT 'r'||id,id,'A','B',5,'review' FROM contracts;
 `;
const tables = [
  'users',
  'projects',
  'applications',
  'contracts',
  'payments',
  'settlements',
  'deliveries',
  'reviews',
];

/** 가상의 Google 연결과 계약 대화를 이전 버전에 넣고 문의 테이블 추가 직전과 직후를 비교한다. */
async function checkInquiryUpgrade(db, apply) {
  // 토큰이나 실제 회원 정보는 쓰지 않는다. A와 B는 위에서 만든 완료 거래의 두 당사자다.
  await db.query(`
    INSERT INTO accounts(id,account_id,provider_id,user_id,updated_at)
      VALUES ('legacy-account','synthetic-google-id','google','A',now());
    INSERT INTO profiles(user_id,role) VALUES ('A','CLIENT'),('B','FREELANCER');
    INSERT INTO chat_messages(id,contract_id,sender_id,request_id,sequence,text)
      VALUES ('old-message','cp1','A','old-request',1,'이전 계약 대화');
    INSERT INTO chat_reads(contract_id,user_id,sequence) VALUES ('cp1','B',1);
  `);
  /** 같은 순서로 모든 행과 열을 비교해 기존 대화가 이동되거나 읽음 수가 바뀌는 경우도 잡는다. */
  async function existingRecords() {
    const rows = {};
    for (const table of ['accounts', 'profiles', 'chat_messages', 'chat_reads'])
      rows[table] = (await db.query('SELECT * FROM ' + table + ' ORDER BY 1')).rows;
    return rows;
  }
  const before = await existingRecords();
  await apply('202612280022_inquiries');
  expect(await existingRecords()).toEqual(before);
  for (const table of ['inquiries', 'inquiry_messages', 'inquiry_reads'])
    expect((await db.query('SELECT * FROM ' + table)).rows).toHaveLength(0);
}

/** 초기 두 버전까지 적용해 과거 거래를 넣은 뒤 나머지 변경 이력을 순서대로 실행하고 전후 자료를 비교한다. */
async function inspectUpgrade(db) {
  const folder = 'backend/prisma/migrations';
  const versions = readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d+/.test(entry.name))
    .map((entry) => entry.name)
    .sort();
  expect(versions.slice(0, 2)).toEqual(['202612280001_initial', '202612280002_guards']);
  expect(versions).toContain('202612280019_payment_check');
  expect(versions).toContain('202612280022_inquiries');
  /** 지정한 버전의 SQL 원본을 읽어 검증용 DB 연결에서 실행한다. */
  const apply = async (version) =>
    db.query(readFileSync(resolve(folder, version, 'migration.sql'), 'utf8'));
  for (const version of versions.slice(0, 2)) await apply(version);
  await db.query(sample);

  /** 테이블별 행을 ID 순서로 읽어 반환한다. 조회 순서의 차이가 자료 변경으로 보이지 않게 한다. */
  const snapshot = async () => {
    const rows = {};
    for (const table of tables)
      rows[table] = (await db.query('SELECT * FROM ' + table + ' ORDER BY id')).rows;
    return rows;
  };
  const before = await snapshot();
  for (const version of versions.slice(2)) {
    if (version === '202612280022_inquiries') await checkInquiryUpgrade(db, apply);
    else await apply(version);
  }
  const after = await snapshot();
  // 새 버전에서 열이 늘어나는 것은 허용한다. 기존 행의 수와 원래 있던 모든 열의 값은 그대로여야 한다.
  for (const table of tables) {
    expect(after[table]).toHaveLength(before[table].length);
    expect(after[table]).toMatchObject(before[table]);
  }
  expect(after.contracts).toHaveLength(11);
  for (const contract of after.contracts) expect(contract.fee_rate).toBe(0);
  for (const row of after.settlements)
    expect(row).toMatchObject({ fee_rate: 0, fee_amount: 0, net_amount: null });
}

it.runIf(process.env.WORKBRIDGE_INTEGRATION === '1')(
  '초기 스키마의 완료 거래 11건을 이전할 때 기존 값과 정산 조건을 보존한다',
  async () => {
    const url = new URL(tradeDatabaseUrl('owner'));
    const server = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 4000 });
    // 초기 스키마부터 재현해야 하므로 같은 임시 서버 안에 다른 테스트와 이름이 겹치지 않는 빈 DB를 만든다.
    const name = 'wb_check_' + randomUUID().replaceAll('-', '');
    await server.connect();
    try {
      const { rows } = await server.query('SHOW data_directory');
      expect(realpathSync.native(rows[0].data_directory)).toEqual(
        realpathSync.native(resolve(process.env.WORKBRIDGE_TRADE_DIR, 'pg')),
      );
      if (!/^wb_check_[0-9a-f]{32}$/.test(name)) throw Error('테스트 DB 이름 오류');
      // 새 DB를 만드는 데 성공해야 아래 정리 단계로 들어가므로 기존 DB를 지우지 않는다.
      await server.query('CREATE DATABASE ' + name);
      try {
        url.pathname = '/' + name;
        const db = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 4000 });
        try {
          await db.connect();
          expect((await db.query('SELECT current_database() AS name')).rows[0].name).toBe(name);
          await inspectUpgrade(db);
        } finally {
          await db.end();
        }
      } finally {
        await server.query('DROP DATABASE ' + name);
      }
    } finally {
      await server.end();
    }
  },
  60000,
);
