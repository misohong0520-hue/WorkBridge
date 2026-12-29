/*
 * app은 Next.js의 URL 구조를 정의하고 각 주소를 기능별 화면에 연결한다.
 * 일치하는 경로나 자료가 없을 때 사용하는 공통 안내 페이지다.
 */

import Link from 'next/link';

import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';

/** 잘못된 주소에서 탐색을 다시 시작할 수 있도록 첫 화면으로 이동할 버튼을 제공한다. */
export default function NotFound() {
  return (
    <main className="wrap pt-12">
      <EmptyState
        title="페이지를 찾을 수 없습니다"
        action={
          <Button asChild>
            <Link href="/">프로젝트 찾기</Link>
          </Button>
        }
      />
    </main>
  );
}
