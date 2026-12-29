/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 테스트 자료를 관리할 소유자 연결과 실제 접근 권한을 확인할 제한된 앱 연결을 분리한다.
 */

import type { PrismaClient } from '../src/generated/prisma/client.js';
import { createPrismaClient } from '../src/lib/prisma-client.js';
import { tradeDatabaseUrl } from './trade-database.js';

/** 자료 준비와 정리에만 사용할 임시 DB 소유자 연결을 만든다. HTTP 요청은 계속 권한이 제한된 앱 계정으로 수행한다. */
export function testOwner() {
  if (process.env.NODE_ENV !== 'test') throw Error('테스트 환경에서만 연결할 수 있습니다.');
  return createPrismaClient(tradeDatabaseUrl('owner'));
}

/** 소유자 연결로 전달받은 작업을 실행한 뒤 성공하거나 예외가 발생해도 연결을 닫는다. */
export async function fixtures<T>(run: (db: PrismaClient) => Promise<T>) {
  const db = testOwner();
  try {
    // await로 작업이 끝날 때까지 기다려야 아래 finally가 쿼리 수행 도중 연결을 닫지 않는다.
    return await run(db);
  } finally {
    await db.$disconnect();
  }
}

/** 일반 앱 권한으로 통합 검사를 진행할 임시 DB 주소를 검증해 반환한다. */
export function localIntegrationUrl() {
  if (process.env.NODE_ENV !== 'test') throw Error('테스트 환경에서만 연결할 수 있습니다.');
  return tradeDatabaseUrl('app');
}
