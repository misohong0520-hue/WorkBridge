/*
 * freelancers/[id]는 URL의 ID에 해당하는 프로필과 로딩, 오류, 찾을 수 없는 경우의 화면을 모은다.
 * ID가 잘못됐거나 공개된 프로필을 찾지 못한 경우의 안내 화면이다.
 */

import Link from 'next/link';

import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';

/** 지금 열 수 없는 프로필임을 알리고 다른 사람을 탐색할 수 있게 프리랜서 목록으로 연결한다. */
export default function ProfileNotFound() {
  return (
    <main className="mx-auto max-w-4xl px-5 py-10">
      <EmptyState
        title="프리랜서를 찾을 수 없습니다"
        action={
          <Button asChild>
            <Link href="/freelancers">프리랜서 목록</Link>
          </Button>
        }
      />
    </main>
  );
}
