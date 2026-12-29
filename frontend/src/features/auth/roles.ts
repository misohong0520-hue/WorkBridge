/*
 * features/auth 폴더는 로그인과 가입, 첫 활동 선택, 현재 회원 조회를 담당한다.
 * 이 파일은 게시와 지원에 필요한 프로필 항목을 활동별로 구분한다.
 */

import type { Me } from './useMe';

type Profile = NonNullable<Me['profile']>;
export type ActivityRole = Profile['role'];

/** 요청한 활동에 빠진 항목을 우선 사용한다. 활동별 목록이 없는 응답에서는 기본 활동이 일치할 때만 공통 목록을 쓴다. */
export function missingForRole(me: Me, role: ActivityRole) {
  const fields = role === 'CLIENT' ? me.missingClientFields : me.missingFreelancerFields;
  // 빈 배열은 이미 필수 항목을 채웠다는 뜻이다. ??는 값이 아예 빠졌거나 null일 때만 오른쪽 대안을 사용한다.
  return fields ?? (role === me.profile?.role ? me.missingFields : []);
}
