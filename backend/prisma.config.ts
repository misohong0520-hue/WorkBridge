/*
 * backend는 API와 데이터 저장, 운영에 필요한 서버 코드를 모은다.
 * Prisma CLI가 읽는 스키마와 변경 이력의 위치, DB 접속 주소의 우선순위를 정한다.
 */

import 'dotenv/config';

import { defineConfig } from 'prisma/config';
export default defineConfig({
  // 폴더를 지정하므로 schema.prisma의 공통 설정과 schema 안에 나뉜 업무 모델을 한꺼번에 읽는다.
  schema: 'prisma/',
  migrations: { path: 'prisma/migrations' },
  // 테이블을 변경할 전용 접속 주소가 있으면 그 주소를 쓰고, 설정이 없을 때만 앱의 접속 주소를 사용한다.
  datasource: { url: process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL },
});
