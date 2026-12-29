'use client';

/*
 * components/layout은 화면을 이동해도 공통으로 사용하는 탐색 영역을 구성한다.
 * 로그인 여부와 보유 권한, 화면 너비에 따라 상단 메뉴와 공고 작성 동선, 메시지함과 알림을 구성한다.
 */

import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { useQueryClient } from '@tanstack/react-query';
import { Bookmark, ChevronDown, LogOut, Menu, Plus } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { type Me, useMe } from '@/features/auth/useMe';
import { InboxLink } from '@/features/chat/Inbox';
import { NotificationBell } from '@/features/notifications/NotificationBell';
import { authClient } from '@/lib/auth-client';
import { cn } from '@/lib/utils';
import { useNavigation } from '@/stores/navigation';

import { Brand } from './Brand';
const nav = [
  ['프로젝트 찾기', '/projects'],
  ['프리랜서 찾기', '/freelancers'],
  ['이용 가이드', '/guide'],
];
const item =
  'block cursor-pointer rounded-lg px-3.5 py-2.5 text-sm font-medium outline-none data-[highlighted]:bg-slate-100';
/** 기본 회원 메뉴에 서버가 부여한 관리 권한별 항목을 추가하고 로그아웃 동작을 연결한다. */
function UserMenu({ me }: { me: Me }) {
  const query = useQueryClient();
  const router = useRouter();
  const links = [
    ['내 프로필', '/me/profile'],
    ['내 프로젝트', '/me/projects'],
    ['지원 내역', '/me/applications'],
    ['직접 의뢰', '/invitations'],
    ['계약 관리', '/contracts'],
    ['결제 내역', '/me/payments'],
    ['수익 내역', '/me/earnings'],
    ['관심 프로젝트', '/me/bookmarks'],
    ['추천 프로젝트', '/me/recommendations'],
    ['내 신고 내역', '/me/reports'],
  ];
  // 활동 종류와 관리자 권한은 별개다. 서버가 부여한 권한이 있는 메뉴만 추가한다.
  if (me.permissions?.includes('METRICS')) links.push(['운영 통계', '/admin']);
  if (me.permissions?.some((p) => p === 'SETTLEMENTS' || p === 'REFUNDS'))
    links.push(['정산 관리', '/admin/settlements']);
  if (me.permissions?.includes('MEMBERS')) links.push(['회원 관리', '/admin/members']);
  if (me.permissions?.includes('REPORTS')) links.push(['신고 관리', '/admin/reports']);
  /** 로그아웃이 성공하면 이전 회원의 조회 캐시를 비우고 홈에서 서버 화면을 새로 읽는다. */
  async function logout() {
    const result = await authClient.signOut();
    if (result.error) {
      toast.error('다시 시도해 주세요.');
      return;
    }
    // 회원별 조회 결과를 비운 뒤 현재 회원을 명시적으로 null로 설정한다. 홈을 다시 불러오는 동안에도 이전 이름이 메뉴에 남지 않는다.
    query.clear();
    query.setQueryData(['me'], null);
    router.replace('/');
    router.refresh();
  }
  return (
    <Dropdown.Root modal={false}>
      <Dropdown.Trigger className="flex items-center gap-1.5 rounded-full" aria-label="내 계정 메뉴">
        <span className="grid size-9 place-items-center rounded-full bg-blue-100 font-bold text-blue-700">
          {me.name.slice(0, 1)}
        </span>
        <ChevronDown className="size-4 text-slate-500 max-[380px]:hidden" />
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          className="panel z-50 max-h-[var(--radix-dropdown-menu-content-available-height)] w-52 overflow-y-auto p-2 shadow-lg"
          align="end"
          sideOffset={12}
        >
          <Dropdown.Label className="px-3.5 py-2 font-semibold">{me.name}</Dropdown.Label>
          {links.map(([label, href]) => (
            <Dropdown.Item asChild key={href}>
              <Link className={item} href={href}>
                {label}
              </Link>
            </Dropdown.Item>
          ))}
          <Dropdown.Separator className="my-1 border-t" />
          <Dropdown.Item
            onSelect={logout}
            className={cn(item, 'flex items-center gap-2 text-slate-600')}
          >
            <LogOut className="size-4" />
            로그아웃
          </Dropdown.Item>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}

/** 현재 주소로 활성 메뉴를 결정한다. 홈도 프로젝트 찾기로 표시하고 링크를 선택하면 모바일 메뉴를 닫는다. */
function NavLinks() {
  const path = usePathname();
  // 여기서는 메뉴 열림 값을 읽을 필요가 없으므로 닫을 때 호출할 변경 함수만 가져온다.
  const close = useNavigation((state) => state.setOpen);
  return nav.map(([label, href]) => {
    const active = path.startsWith(href) || (href === '/projects' && path === '/');
    return (
      <Link
        key={href}
        href={href}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'flex items-center py-3 text-[16px] font-semibold transition-colors hover:text-primary md:h-full',
          active ? 'text-primary' : 'text-slate-700',
        )}
        onClick={() => close(false)}
      >
        {label}
      </Link>
    );
  });
}

/** 회원에게는 메시지함과 알림을 각각 표시하고 방문자에게는 인증 링크를 제공한다. 모바일에서도 읽지 않은 수를 바로 볼 수 있다. */
export function Header() {
  const { data: me } = useMe();
  const { open, setOpen } = useNavigation();
  const addHref = me ? '/projects/new' : '/sign-in?next=/projects/new';
  return (
    <header className="relative z-20 border-b bg-white">
      <div className="wrap flex h-[68px] items-center gap-2 max-[400px]:gap-0 max-[400px]:px-3 md:h-[76px]">
        <Brand />
        <nav className="ml-8 hidden h-full gap-7 lg:ml-12 lg:flex lg:gap-10">
          <NavLinks />
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-1 max-[380px]:gap-0 sm:gap-4">
          <Link
            className="mr-2 hidden items-center gap-1 border-r pr-6 text-[15px] font-semibold text-slate-700 hover:text-primary lg:flex"
            href={addHref}
          >
            <Plus size={17} />
            프로젝트 등록
          </Link>
          {me ? (
            <>
              <Link
                href="/me/bookmarks"
                aria-label="관심 프로젝트"
                className="hidden text-slate-600 hover:text-primary sm:block"
              >
                <Bookmark size={21} />
              </Link>
              <InboxLink userId={me.id} />
              <NotificationBell />
              <UserMenu me={me} />
            </>
          ) : (
            <>
              <Link
                href="/sign-in"
                className="p-1 text-[14px] font-semibold text-slate-700 hover:text-primary sm:text-[15px]"
              >
                로그인
              </Link>
              <Button asChild className="h-9 rounded-[10px] px-3 sm:h-10 sm:px-5">
                <Link href="/sign-up">회원가입</Link>
              </Button>
            </>
          )}
          <button
            aria-label="메뉴"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="p-1 lg:hidden"
          >
            <Menu size={22} />
          </button>
        </div>
      </div>
      {open && (
        <nav className="absolute w-full border-t bg-white px-6 py-3 shadow-lg lg:hidden">
          <NavLinks />
          <Link className="block py-3 font-semibold" href={addHref} onClick={() => setOpen(false)}>
            프로젝트 등록
          </Link>
        </nav>
      )}
    </header>
  );
}
