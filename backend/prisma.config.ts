/*
 * backend는 API와 데이터 저장, 운영에 필요한 서버 코드를 모은다.
 * Prisma CLI에 스키마와 변경 이력의 위치를 알려 주고 DB 변경용 연결을 앱 연결과 대조한다.
 */

import 'dotenv/config';

import { defineConfig } from 'prisma/config';

import { databaseTarget } from './src/config/database.js';

/** 변경용 주소가 없으면 DB 접속 없이 스키마 검증과 코드 생성만 할 수 있다. 앱 계정으로 대신 접속하지 않는다. */
function migrationDatasource() {
  const url = process.env.MIGRATION_DATABASE_URL?.trim();
  if (!url) return;
  const owner = databaseTarget(url);
  if (!owner?.user || owner.user === 'workbridge_app')
    throw Error('MIGRATION_DATABASE_URL에 스키마 변경용 PostgreSQL 계정을 지정하세요.');

  // 배포 도구가 전용 주소만 받을 수도 있다. 두 주소가 있으면 같은 DB에 서로 다른 계정으로 연결해야 한다.
  if (process.env.DATABASE_URL !== undefined) {
    const app = databaseTarget(process.env.DATABASE_URL);
    if (
      !app?.user ||
      app.user === owner.user ||
      app.host !== owner.host ||
      app.port !== owner.port ||
      app.database !== owner.database
    )
      throw Error('DATABASE_URL과 MIGRATION_DATABASE_URL은 같은 DB의 서로 다른 계정이어야 합니다.');
  }
  return { url };
}

export default defineConfig({
  // 폴더를 지정하므로 schema.prisma의 공통 설정과 schema 안에 나뉜 업무 모델을 한꺼번에 읽는다.
  schema: 'prisma/',
  migrations: { path: 'prisma/migrations' },
  datasource: migrationDatasource(),
});
