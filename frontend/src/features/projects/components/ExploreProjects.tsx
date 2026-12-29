'use client';

/*
 * features/projects/components 폴더는 공고를 검색하고 조건에 맞는 프로젝트를 비교하거나 저장하는 화면을 모은다.
 * 이 파일은 검색창, 분야 선택, 상세 필터와 공고 목록을 한 화면에 연결한다.
 */

import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  CodeXml,
  Ellipsis,
  Languages,
  LayoutGrid,
  Megaphone,
  PenTool,
  Sparkles,
  Video,
} from 'lucide-react';
import Link from 'next/link';

import { EmptyState } from '@/components/common/EmptyState';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { Button } from '@/components/ui/button';
import { CATEGORIES } from '@/constants/projects';
import { useMe } from '@/features/auth/useMe';
import { cn } from '@/lib/utils';

import { PAGE_SIZE, useProjects } from '../hooks/useProjects';
import { ProjectFilter } from './ProjectFilter';
import { ProjectHero } from './ProjectHero';
import { ProjectList } from './ProjectList';

// 분야 버튼은 아래에서 전체 선택을 먼저 붙인 뒤 CATEGORIES 순으로 만든다. 아이콘의 위치도 그 순서에 맞춘다.
const categoryIcons = [
  LayoutGrid,
  CodeXml,
  PenTool,
  ClipboardList,
  Megaphone,
  Video,
  Languages,
  Ellipsis,
];

/** 빈 문자열은 전체 분야를 뜻한다. 현재 분야를 버튼의 선택 상태로 알리고 클릭한 값을 상위 화면에 전달한다. */
function Categories({ value, select }: { value: string; select: (category: string) => void }) {
  return (
    <nav
      aria-label="프로젝트 분야"
      className="my-4 flex [scrollbar-width:thin] gap-2 overflow-x-auto py-1 sm:my-6 sm:flex-wrap sm:gap-2.5 max-sm:[&>button]:shrink-0"
    >
      {['', ...CATEGORIES].map((category, index) => {
        const Icon = categoryIcons[index];
        return (
          <button
            type="button"
            key={category}
            onClick={() => select(category)}
            aria-pressed={category === value}
            className={cn(
              'flex h-10 items-center gap-2 rounded-full border bg-white px-3.5 text-sm font-semibold text-slate-700 transition hover:border-blue-400 sm:h-[44px] sm:px-5 sm:text-[15px]',
              category === value && 'border-primary bg-primary text-white shadow-sm',
            )}
          >
            <Icon size={18} strokeWidth={1.9} />
            {category || '전체'}
          </button>
        );
      })}
    </nav>
  );
}

/** 여러 페이지가 있을 때만 이전·다음 버튼과 현재 페이지 주변 번호를 최대 다섯 개까지 보여 준다. */
function Pagination({
  total,
  page,
  select,
}: {
  total: number;
  page: number;
  select: (page: number) => void;
}) {
  const count = Math.ceil(total / PAGE_SIZE);
  if (count <= 1) return null;
  // 현재 페이지를 가운데에 두되 첫 페이지와 마지막 페이지 근처에서는 번호 묶음을 안쪽으로 옮긴다.
  // 예를 들어 총 8쪽 중 8쪽을 보고 있으면 4부터 8까지 다섯 번호를 보여 준다.
  const first = Math.max(1, Math.min(count - 4, page - 2));
  return (
    <nav className="mt-9 flex items-center justify-center gap-1" aria-label="프로젝트 페이지">
      <Button
        aria-label="이전 페이지"
        disabled={page === 1}
        onClick={() => select(page - 1)}
        variant="ghost"
        size="icon"
      >
        <ChevronLeft />
      </Button>
      {Array.from({ length: Math.min(count, 5) }, (_, i) => first + i).map((index) => (
        <Button
          key={index}
          variant={page === index ? 'default' : 'ghost'}
          size="icon"
          aria-current={page === index ? 'page' : undefined}
          onClick={() => select(index)}
        >
          {index}
        </Button>
      ))}
      <Button
        aria-label="다음 페이지"
        disabled={page === count}
        onClick={() => select(page + 1)}
        variant="ghost"
        size="icon"
      >
        <ChevronRight />
      </Button>
    </nav>
  );
}

/** 검색 조건이나 정렬을 바꾸면 첫 페이지부터 표시하고 조회 실패 시 재시도, 결과가 없을 때는 조건 초기화를 제공한다. */
export function ExploreProjects() {
  const { data: me } = useMe();
  const { filters, update, projects } = useProjects(me?.id);
  const result = projects.data;
  return (
    <main className="wrap pt-5 md:pt-8">
      <ProjectHero search={filters.search} onSearch={(search) => update({ search, page: 1 })} />
      <Categories value={filters.category} select={(category) => update({ category, page: 1 })} />
      <section id="results" className="scroll-mt-5 pt-2">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <h2 className="text-[22px] font-bold tracking-[-.035em] md:text-[25px]">
              {
                { OPEN: '모집 중인', SCHEDULED: '모집 예정', CLOSED: '모집 마감', ALL: '전체' }[
                  filters.status
                ]
              }{' '}
              프로젝트{' '}
              <span className="ml-1 text-primary" aria-live="polite">
                {result?.total.toLocaleString('ko-KR')}
              </span>
            </h2>
            {me?.profile && (
              <Link
                className="flex items-center gap-1 text-sm font-semibold text-primary"
                href="/me/recommendations"
              >
                <Sparkles size={15} />
                맞춤 추천
              </Link>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <ProjectFilter filters={filters} apply={(values) => update({ ...values, page: 1 })} />
            <div className="relative">
              <select
                aria-label="정렬"
                value={filters.sort}
                onChange={(event) =>
                  update({ sort: event.target.value as typeof filters.sort, page: 1 })
                }
                className="h-10 appearance-none rounded-[10px] border bg-white pr-9 pl-4 text-sm font-semibold text-slate-700 hover:border-blue-400"
              >
                <option value="latest">최신순</option>
                <option value="deadline">마감 임박순</option>
                <option value="budget">예산 높은순</option>
              </select>
              <ChevronDown
                size={16}
                className="pointer-events-none absolute top-3 right-3 text-slate-600"
              />
            </div>
          </div>
        </div>
        {projects.isPending && <LoadingSkeleton />}
        {projects.error && (
          <ErrorMessage message={projects.error.message} onRetry={() => projects.refetch()} />
        )}
        {result && result.items.length === 0 && (
          <EmptyState
            title="조건에 맞는 프로젝트가 없습니다"
            description="다른 분야를 선택하거나 검색 조건을 변경해 보세요."
            action={
              <Button variant="outline" onClick={() => update(null)}>
                전체 프로젝트 보기
              </Button>
            }
          />
        )}
        {result && result.items.length > 0 && (
          <>
            <ProjectList items={result.items} />
            <Pagination
              total={result.total}
              page={filters.page}
              select={(page) => {
                update({ page });
                document.getElementById('results')?.scrollIntoView({ behavior: 'smooth' });
              }}
            />
          </>
        )}
      </section>
    </main>
  );
}
