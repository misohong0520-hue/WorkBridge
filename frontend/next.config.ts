/*
 * frontend는 Next.js로 사용자 화면을 구성하고 API 서버와 연결한다.
 * Next.js가 사용할 API 주소를 확인하고 개발·배포와 브라우저 검사의 빌드 결과를 분리한다.
 */

import type { NextConfig } from 'next';

const isBrowserTest = process.env.WORKBRIDGE_E2E === '1';
const standalone = process.env.WORKBRIDGE_STANDALONE === '1';

/** API 경로는 요청할 때 붙인다. 잘못된 주소에 계정 정보가 섞였을 수 있어 오류에는 변수 이름만 남긴다. */
function validateOrigin(name: 'NEXT_PUBLIC_API_URL' | 'API_INTERNAL_URL') {
  const value = process.env[name];
  // 값이 없으면 앱의 기본 주소를 쓴다. 공개 주소를 비워 두면 브라우저는 웹과 같은 서버를 호출한다.
  if (value === undefined || (name === 'NEXT_PUBLIC_API_URL' && value === '')) return;
  if (!/^https?:\/\/[^\s/?#@\\]+$/i.test(value) || !URL.canParse(value)) {
    throw new Error(`${name}에는 경로나 끝 슬래시 없이 HTTP 또는 HTTPS 서버 주소만 입력하세요.`);
  }
}

validateOrigin('NEXT_PUBLIC_API_URL');
validateOrigin('API_INTERNAL_URL');

if (isBrowserTest && standalone) {
  throw new Error('WORKBRIDGE_E2E와 WORKBRIDGE_STANDALONE은 동시에 켤 수 없습니다.');
}
// 공개 주소는 빌드할 때 고정된다. 서버에서 미리 그리는 화면도 같은 검사 전용 API에 연결해야 한다.
if (
  isBrowserTest &&
  (process.env.NEXT_PUBLIC_API_URL !== 'http://localhost:4101' ||
    process.env.API_INTERNAL_URL !== 'http://127.0.0.1:4101')
) {
  throw new Error(
    '검사 빌드에는 NEXT_PUBLIC_API_URL=http://localhost:4101과 API_INTERNAL_URL=http://127.0.0.1:4101을 설정하세요.',
  );
}

const nextConfig: NextConfig = {
  // 배포 환경에서만 별도로 켜는 옵션이다. 실행에 필요한 서버 파일과 의존성을 모아 복사할 수 있는 형태로 만든다.
  output: standalone ? 'standalone' : undefined,
  // 브라우저 검사 결과물이 일반 개발 캐시를 덮어쓰지 않게 출력 폴더를 분리한다.
  distDir: isBrowserTest ? '.next-e2e' : '.next',
  devIndicators: false,
  poweredByHeader: false,
  // 루트 AGENTS.md만 사용하도록 Next.js의 세 가지 자동 생성 옵션을 모두 끈다.
  agentRules: false,
  experimental: { cpus: 3, agentUpgrade: false, agentFeedback: false },
};
export default nextConfig;
