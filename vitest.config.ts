/*
 * 프로젝트 루트에서 프런트엔드와 백엔드가 함께 쓰는 개발 도구를 설정한다.
 * Vitest가 실행할 서버와 화면의 검사 파일, 공통 제한 시간과 테스트 환경을 정한다.
 */

import { defineConfig } from 'vitest/config';

export default defineConfig({
  // 루트의 개인 환경 파일은 자동으로 읽지 않는다. 통합 검사에 필요한 값은 임시 DB 실행기가 전달한다.
  envDir: false,
  test: {
    include: ['backend/tests/**/*.test.{ts,mjs}', 'frontend/src/**/*.test.{ts,tsx}'],
    testTimeout: 20000,
    env: { NODE_ENV: 'test' },
  },
});
