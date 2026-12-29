'use client';

/*
 * features/profile/components 폴더는 회원이 공개 프로필을 살펴보고 자신의 정보와 포트폴리오를 관리하는 화면을 모은다.
 * 이 파일은 검색어와 보유 기술 조건을 받아 프리랜서 카드와 페이지 이동 버튼을 배치한다.
 */

import { ChevronLeft, ChevronRight, RotateCcw, Search } from 'lucide-react';
import type { FormEvent } from 'react';

import { EmptyState } from '@/components/common/EmptyState';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { Button } from '@/components/ui/button';

import { useFreelancers } from '../hooks/useFreelancers';
import { PAGE_SIZE } from '../profile.api';
import { FreelancerCard } from './FreelancerCard';

/** URL에서 읽은 조건으로 검색란을 채우고 조회 중, 오류, 결과 없음, 목록을 구분해 보여 준다. */
export function FreelancerSearch() {
  // 뒤로 가기로 주소의 검색 조건이 바뀌면 아래 폼의 key도 바뀐다. 입력란을 새로 만들어 복원된 조건을 기본값으로 보여 준다.
  const { filters, update, results } = useFreelancers();
  const total = results.data?.total ?? 0;
  const hasFilter = Boolean(filters.search || filters.skill || filters.page !== 1);

  /** 검색 조건의 앞뒤 공백을 지우고 첫 페이지로 돌아가 이전 페이지 번호 때문에 결과를 놓치지 않게 한다. */
  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const search = String(fields.get('search') ?? '').trim();
    const skill = String(fields.get('skill') ?? '').trim();
    void update({ search, skill, page: 1 });
  }

  /** 검색 조건은 그대로 두고 페이지 번호만 바꾼 뒤 결과 제목이 보이도록 스크롤한다. */
  function handlePage(page: number) {
    void update({ page });
    document.getElementById('freelancer-results')?.scrollIntoView({ block: 'start' });
  }

  return (
    <>
      <form
        role="search"
        aria-label="프리랜서 검색"
        key={JSON.stringify(filters)}
        onSubmit={handleSearch}
        className="panel grid items-end gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)_auto] sm:p-5"
      >
        <label className="label">
          검색어
          <input
            className="field"
            type="search"
            name="search"
            maxLength={200}
            defaultValue={filters.search}
            placeholder="이름, 소개, 경력 또는 기술 검색"
          />
        </label>
        <label className="label">
          보유 기술
          <input
            className="field"
            type="search"
            name="skill"
            maxLength={40}
            defaultValue={filters.skill}
            placeholder="예) React"
          />
        </label>
        <Button type="submit" className="h-12">
          <Search aria-hidden />
          검색
        </Button>
      </form>
      <section id="freelancer-results" className="mt-8 scroll-mt-6">
        <div className="mb-5 flex items-center justify-between gap-3">
          <h2 className="text-xl font-bold sm:text-2xl">
            프리랜서{' '}
            <span aria-live="polite" className="text-primary">
              {results.data && total.toLocaleString('ko-KR')}
            </span>
          </h2>
          {hasFilter && (
            <Button variant="ghost" size="sm" onClick={() => update(null)}>
              <RotateCcw aria-hidden /> 초기화
            </Button>
          )}
        </div>
        {results.isPending && <LoadingSkeleton />}
        {results.error && (
          <ErrorMessage message={results.error.message} onRetry={() => results.refetch()} />
        )}
        {results.data && results.data.items.length === 0 && (
          <EmptyState
            title="조건에 맞는 프리랜서가 없습니다"
            description="다른 검색어나 기술 이름으로 찾아보세요."
            action={
              hasFilter && (
                <Button variant="outline" onClick={() => update(null)}>
                  전체 보기
                </Button>
              )
            }
          />
        )}
        {results.data && results.data.items.length > 0 && (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {results.data.items.map((person) => (
              <FreelancerCard key={person.id} person={person} />
            ))}
          </div>
        )}
        {total > PAGE_SIZE && (
          <nav aria-label="프리랜서 페이지" className="mt-8 flex items-center justify-center gap-4">
            <Button
              variant="outline"
              size="icon"
              disabled={filters.page <= 1}
              aria-label="이전 페이지"
              onClick={() => handlePage(filters.page - 1)}
            >
              <ChevronLeft />
            </Button>
            <span className="text-sm font-semibold text-slate-700">
              {filters.page} / {Math.ceil(total / PAGE_SIZE)}
            </span>
            <Button
              variant="outline"
              size="icon"
              disabled={filters.page * PAGE_SIZE >= total}
              aria-label="다음 페이지"
              onClick={() => handlePage(filters.page + 1)}
            >
              <ChevronRight />
            </Button>
          </nav>
        )}
      </section>
    </>
  );
}
