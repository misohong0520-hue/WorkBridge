/*
 * features/profile/components 폴더는 회원이 공개 프로필을 살펴보고 자신의 정보와 포트폴리오를 관리하는 화면을 모은다.
 * 이 파일은 검색 카드와 프로필 제목 옆에 표시할 사진이나 이름 첫 글자를 결정한다.
 */

import Image from 'next/image';

import { API_ORIGIN } from '@/lib/api';

const colors = [
  'bg-blue-100 text-blue-700',
  'bg-emerald-100 text-emerald-700',
  'bg-indigo-100 text-indigo-700',
  'bg-amber-100 text-amber-800',
];

/** 해당 회원 ID와 버전 표시가 있는 사진 경로만 사용한다. 그 외에는 이름의 첫 글자에 따라 배경색을 고른다. */
export function ProfileInitial({
  name,
  image,
  id,
}: {
  name: string;
  image?: string | null;
  id?: string;
}) {
  if (image && id && image.startsWith('/api/v1/avatars/' + id + '?v=')) {
    return (
      <Image
        unoptimized
        src={API_ORIGIN + image}
        alt=""
        width="56"
        height="56"
        className="size-14 shrink-0 rounded-full object-cover"
      />
    );
  }
  const initial = Array.from(name.trim())[0] ?? 'W';
  // 이름의 첫 글자를 숫자로 바꾸고 색상 개수로 나눈 나머지를 쓴다. 다시 방문해도 같은 글자에는 같은 색을 고른다.
  const tone = colors[initial.charCodeAt(0) % colors.length];
  return (
    <span
      aria-hidden
      className={`grid size-14 shrink-0 place-items-center rounded-full text-xl font-bold ${tone}`}
    >
      {initial}
    </span>
  );
}
