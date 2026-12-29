/*
 * features/auth 폴더는 로그인과 가입, 첫 활동 선택, 현재 회원 조회를 담당한다.
 * 이 파일은 인증 전 보고 있던 경로를 검증해 전달하고 복귀할 곳이 없을 때 시작 화면을 고른다.
 */

/** 앱 내부의 절대 경로만 그대로 돌려준다. 외부 주소로 해석될 수 있는 값이나 인증 화면을 반복할 경로는 빈 문자열로 바꾼다. */
export function safeNext(path: string | null) {
  // 예를 들어 /projects는 현재 사이트 안의 경로지만 //example.com은 브라우저가 다른 사이트 주소로 해석한다.
  if (!path?.startsWith('/') || path.startsWith('//') || /[\\\u0000-\u001f]/.test(path)) return '';
  if (/^\/(onboarding|sign-in|sign-up)(?:[/?#]|$)/.test(path)) return '';
  return path;
}

/** 복귀 경로의 검색 조건이나 구분자가 섞이지 않도록 전체를 next 값 하나로 인코딩한다. 경로가 비면 기본 주소를 쓴다. */
export function withNext(route: string, path: string) {
  return path ? route + '?next=' + encodeURIComponent(path) : route;
}

/** 의뢰인은 내 공고로, 프리랜서는 공고 탐색으로 보낸다. 첫 활동으로 정하는 것은 시작 화면이다. */
export const homeFor = (role: 'CLIENT' | 'FREELANCER') =>
  role === 'CLIENT' ? '/me/projects' : '/projects';
