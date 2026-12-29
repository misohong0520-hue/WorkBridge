/*
 * 프로젝트 루트에서 프런트엔드와 백엔드가 함께 쓰는 개발 도구를 설정한다.
 * Vitest가 실행할 서버와 화면의 검사 파일, 공통 제한 시간과 테스트 환경을 정한다.
 */

import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    include: ['backend/tests/**/*.test.{ts,mjs}', 'frontend/src/**/*.test.ts'],
    testTimeout: 20000,
    env: { NODE_ENV: 'test' },
  },
});
