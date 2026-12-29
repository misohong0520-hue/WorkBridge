'use client';

/*
 * components/common은 여러 기능에서 같은 방식으로 사용하는 안내와 입력 요소를 모은다.
 * 회원 전용 영역에 들어갈 때 현재 세션과 최초 프로필 설정 여부를 확인하는 공통 컴포넌트다.
 */

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { EmptyState } from '@/components/common/EmptyState';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { Button } from '@/components/ui/button';
import type { ActivityRole } from '@/features/auth/roles';
import { type Me, useMe } from '@/features/auth/useMe';

type AccessGateProps = {
  role?: ActivityRole;
  children: (me: Me) => ReactNode;
};

/** 불러오는 중과 오류, 비회원 상태를 구분한다. 프로필이 필요한 경우 설정을 안내하고 준비된 회원 정보는 자식에 전달한다. */
export function AccessGate({ role, children }: AccessGateProps) {
  const { data: me, isPending, error, refetch } = useMe();
  // 로그인이나 프로필 설정을 마친 뒤 원래 화면으로 돌아올 수 있게 현재 경로를 next에 담는다. 검색 조건은 이 경로에 포함되지 않는다.
  const path = usePathname();
  if (isPending) return <LoadingSkeleton />;
  if (error) return <ErrorMessage message={error.message} onRetry={() => refetch()} />;
  if (!me) {
    return (
      <EmptyState
        title="로그인이 필요합니다"
        action={
          <Button asChild>
            <Link href={`/sign-in?next=${encodeURIComponent(path)}`}>로그인</Link>
          </Button>
        }
      />
    );
  }
  // role은 첫 프로필 설정이 필요한 화면인지 판단하는 데 쓴다. 가입 때 고른 활동과 다르다는 이유로 차단하지 않는다.
  if (!me.profile && role) {
    return (
      <EmptyState
        title="먼저 프로필을 설정해 주세요"
        action={
          <Button asChild>
            <Link href={`/onboarding?next=${encodeURIComponent(path)}`}>시작하기</Link>
          </Button>
        }
      />
    );
  }
  // children은 화면을 만드는 함수다. 위 검사를 통과한 뒤에만 호출하므로 안쪽에서 로그인한 회원의 ID를 바로 사용할 수 있다.
  return children(me);
}
