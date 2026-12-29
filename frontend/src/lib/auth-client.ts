/*
 * frontend/src/lib는 여러 화면에서 함께 쓰는 통신과 인증, 스타일 관련 도구를 설정한다.
 * 브라우저에서 이메일과 Google 인증, 세션 확인과 로그아웃에 사용할 Better Auth 클라이언트를 만든다.
 */

import { createAuthClient } from 'better-auth/react';

import { API_ORIGIN } from './api';
// 로그인 요청은 Better Auth의 /api/auth 아래로 간다. 개발 화면과 API의 포트가 달라도 브라우저가 쿠키를 함께 보낼 수 있도록 한다.
export const authClient = createAuthClient({
  baseURL: API_ORIGIN || undefined,
  fetchOptions: { credentials: 'include' },
});
