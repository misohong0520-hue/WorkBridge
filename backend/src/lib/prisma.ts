/*
 * backend/src/lib는 여러 기능에서 함께 쓰는 인증과 DB 연결을 관리한다.
 * 공용 Prisma 연결과 사용자별 트랜잭션을 제공한다. 서버의 사용자 ID를 DB 행 접근 정책에 전달하는 지점이다.
 */

import { env } from '../config/env.js';
import type { Prisma } from '../generated/prisma/client.js';
import { createPrismaClient } from './prisma-client.js';

export const prisma = createPrismaClient(env.DATABASE_URL);

/**
 * 사용자 ID와 DB 작업 함수(fn)를 받아 하나의 트랜잭션으로 실행한다. fn이 반환한 값이 호출 결과가 되고 오류가 나면 변경을 되돌린다.
 * 같은 요청의 쿼리는 전달받은 tx를 사용해야 한다. 공용 prisma를 직접 호출하면 다른 연결에서 실행되어 사용자 설정을 읽지 못할 수 있다.
 * 여러 조회 결과가 같은 시점을 기준으로 해야 할 때만 호출자가 격리 수준을 지정한다. 생략하면 DB 기본값을 유지한다.
 */
export async function withActor<T>(
  userId: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: { isolationLevel: Prisma.TransactionIsolationLevel },
) {
  return prisma.$transaction(async (tx) => {
    // 세 번째 인자 true는 설정을 현재 트랜잭션으로 제한한다. 다음 사용자가 같은 연결을 받아도 권한이 섞이지 않는다.
    await tx.$queryRaw`SELECT set_config('app.user_id', ${userId}, true)`;
    // 이제 DB의 행별 접근 정책(RLS)이 app.user_id를 읽어 이 회원에게 허용된 행인지 판단할 수 있다.
    return fn(tx);
  }, options);
}
