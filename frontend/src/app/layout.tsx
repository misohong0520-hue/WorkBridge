/*
 * app은 Next.js의 URL 구조를 정의하고 각 주소를 기능별 화면에 연결한다.
 * 모든 페이지에 공통으로 적용할 언어, 글꼴, 문서 제목 형식과 화면 골격을 정의한다.
 */

import 'pretendard/dist/web/variable/pretendardvariable.css';
import './globals.css';

import type { Metadata } from 'next';
import Link from 'next/link';

import { Header } from '@/components/layout/Header';

import { Providers } from './providers';
// 하위 페이지가 제목을 지정하면 %s 위치에 그 제목이 들어간다. 제목을 지정하지 않으면 기본 제목을 사용한다.
export const metadata: Metadata = {
  title: { default: 'WorkBridge | 프로젝트 찾기', template: '%s · WorkBridge' },
  description:
    '프로젝트를 찾고, 전문가를 만나보세요. 지원부터 계약, 완료까지 워크브릿지에서 관리할 수 있습니다.',
};

/**
 * 현재 주소의 페이지가 children 자리에 들어간다. 헤더와 페이지를 함께 Providers로 감싸 같은 조회 결과를 공유한다.
 * 키보드 사용자는 ‘본문 바로가기’ 링크로 반복되는 상단 메뉴를 건너뛸 수 있다.
 */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body className="flex min-h-screen flex-col antialiased">
        <Providers>
          <a href="#content" className="sr-only focus:not-sr-only">
            본문 바로가기
          </a>
          <Header />
          <div id="content" className="flex-1">
            {children}
          </div>
          <footer className="mt-12 border-t bg-white text-sm text-slate-500">
            <div className="wrap flex items-center justify-between py-8">
              <span>© WorkBridge</span>
              <Link href="/guide">이용 가이드</Link>
            </div>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
