/*
 * backend/src/lib는 여러 기능에서 함께 쓰는 인증과 DB 연결을 관리한다.
 * PostgreSQL 드라이버 설정과 Prisma 객체 생성 방법을 통일한다. 실제 공유 연결은 prisma.ts에서 만든다.
 */

import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from '../generated/prisma/client.js';

/** 접속 주소에 사용할 시간대와 쿼리 처리 옵션을 정한 어댑터를 만들고 Prisma 클라이언트에 연결한다. */
export function createPrismaClient(connectionString: string) {
  const adapter = new PrismaPg({
    connectionString,
    // 드라이버가 오프셋 없이 보낸 Date는 이 연결에서 UTC로 해석한다.
    options: '-c TimeZone=UTC',
    // 여러 조회가 한꺼번에 들어오면 앞선 결과를 기다리는 동안 다음 쿼리도 보낼 수 있게 한다. 하나의 트랜잭션 안에서 순서는 유지된다.
    pipeline: true,
  });
  return new PrismaClient({ adapter });
}
