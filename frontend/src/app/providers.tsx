'use client';

/*
 * app은 Next.js의 URL 구조를 정의하고 각 주소를 기능별 화면에 연결한다.
 * 클라이언트 전용 기능인 조회 캐시, URL 조건 관리와 일시적인 안내 메시지를 한 곳에서 연결한다.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NuqsAdapter } from 'nuqs/adapters/next/app';
import { type ReactNode, useState } from 'react';
import { Toaster } from 'sonner';

/** 하위 화면들이 같은 QueryClient와 주소 상태를 사용하게 감싸고 안내 메시지를 화면 아래에 배치한다. */
export function Providers({ children }: { children: ReactNode }) {
  // 처음 화면을 열 때만 QueryClient를 만든다. 화면이 다시 그려져도 앞서 조회한 결과가 남는다.
  // 개별 설정이 없으면 실패 시 한 번 더 요청하고, 성공한 결과는 15초 동안 최신으로 본다. 15초마다 다시 요청하는 설정은 아니다.
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 15000 } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <NuqsAdapter>{children}</NuqsAdapter>
      <Toaster position="bottom-center" richColors />
    </QueryClientProvider>
  );
}
