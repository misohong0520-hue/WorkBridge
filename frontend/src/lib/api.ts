/*
 * frontend/src/lib는 여러 화면에서 함께 쓰는 통신과 인증, 스타일 관련 도구를 설정한다.
 * 서버 렌더링과 브라우저의 API 주소를 구분하고 요청 옵션과 실패 응답을 통일한다.
 */

import createClient from 'openapi-fetch';

import type { paths } from '@/generated/api';
export const API_ORIGIN =
  process.env.NEXT_PUBLIC_API_URL ??
  (process.env.NODE_ENV === 'development' ? 'http://localhost:4000' : '');
// Next.js 서버에서는 내부 주소로 요청하고 브라우저에서는 외부에 공개된 주소를 사용한다.
const origin =
  typeof window === 'undefined' ? (process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:4000') : API_ORIGIN;
// apiClient는 생성된 API 명세에서 경로와 응답 타입을 찾는다. 아래 api 함수에는 호출하는 쪽이 응답 타입 T와 업무 경로를 지정한다.
export const apiClient = createClient<paths>({
  baseUrl: origin,
  credentials: 'include',
  cache: 'no-store',
});
export class ApiError extends Error {
  /** 화면에 표시할 설명과 HTTP 상태, 업무 오류 코드를 한 객체에 담아 호출한 화면에서 분기할 수 있게 한다. */
  constructor(
    message: string,
    public status: number,
    public code: string,
  ) {
    super(message);
  }
}

/**
 * 예를 들어 /projects를 넘기면 /api/v1/projects로 요청한다. 브라우저에서는 로그인 쿠키도 함께 보낼 수 있다.
 * T는 호출한 코드가 기대하는 결과 타입이다. 실제 응답의 필드까지 검사하는 기능은 없다.
 */
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  // 파일 업로드에는 브라우저가 경계 문자열을 포함한 전송 형식을 직접 붙여야 한다.
  if (options.body && !(options.body instanceof FormData))
    headers.set('Content-Type', 'application/json');
  const response = await fetch(origin + '/api/v1' + path, {
    ...options,
    headers,
    cache: 'no-store',
    credentials: 'include',
  });
  // 삭제처럼 본문 없이 끝난 요청은 JSON으로 읽지 않는다.
  if (response.status === 204) return undefined as T;
  // fetch는 서버가 404를 보내도 응답을 돌려준다. 본문을 해석할 수 없을 때도 상태 코드와 기본 메시지로 실패를 알릴 수 있게 한다.
  const result = await response.json().catch(() => null);
  if (!response.ok)
    throw new ApiError(
      result?.message ?? '요청을 처리하지 못했습니다.',
      response.status,
      result?.code ?? 'UNKNOWN',
    );
  return result as T;
}
