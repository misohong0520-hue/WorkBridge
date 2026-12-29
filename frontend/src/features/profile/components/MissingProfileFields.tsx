/*
 * features/profile/components 폴더는 회원이 공개 프로필을 살펴보고 자신의 정보와 포트폴리오를 관리하는 화면을 모은다.
 * 이 파일은 공고를 올리거나 지원하기 전에 추가로 필요한 프로필 정보를 안내한다.
 */

import { type ActivityRole, missingForRole } from '@/features/auth/roles';
import type { Me } from '@/features/auth/useMe';

const labels: Record<string, string> = {
  bio: '소개',
  companyName: '회사명',
  industry: '사업 분야',
  category: '활동 카테고리',
  skills: '보유 기술',
  yearsExperience: '경력 연수',
  hourlyRate: '시간당 단가',
  portfolio: '포트폴리오 1건 (비공개 가능)',
};

/** 현재 활동에 빠진 항목을 한글 이름으로 바꿔 보여 준다. 모두 입력했다면 안내 영역을 생략한다. */
export function MissingProfileFields({ me, role }: { me: Me; role: ActivityRole }) {
  const fields = missingForRole(me, role);
  if (!fields.length) return null;
  return (
    <p role="status" className="mb-3 text-sm leading-6 break-keep text-amber-900">
      {role === 'CLIENT' ? '프로젝트 게시' : '지원서 제출'} 전에 다음 항목을 작성해 주세요.
      <strong className="mt-1 block">{fields.map((field) => labels[field]).join(' · ')}</strong>
    </p>
  );
}
