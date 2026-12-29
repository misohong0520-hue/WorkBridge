/*
 * frontend는 Next.js로 사용자 화면을 구성하고 API 서버와 연결한다.
 * Next.js 실행 방식에 따라 배포용 결과물과 브라우저 검사용 빌드 경로를 선택한다.
 */

import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // 배포 환경에서만 별도로 켜는 옵션이다. 실행에 필요한 서버 파일과 의존성을 모아 복사할 수 있는 형태로 만든다.
  output: process.env.WORKBRIDGE_STANDALONE === '1' ? 'standalone' : undefined,
  // 브라우저 검사 결과물이 일반 개발 캐시를 덮어쓰지 않게 출력 폴더를 분리한다.
  distDir: process.env.WORKBRIDGE_E2E === '1' ? '.next-e2e' : '.next',
  devIndicators: false,
  poweredByHeader: false,
  // 루트 AGENTS.md만 사용하도록 Next.js의 세 가지 자동 생성 옵션을 모두 끈다.
  agentRules: false,
  experimental: { cpus: 3, agentUpgrade: false, agentFeedback: false },
};
export default nextConfig;
