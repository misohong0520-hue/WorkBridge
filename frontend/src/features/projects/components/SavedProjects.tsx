'use client';

/*
 * features/projects/components 폴더는 공고를 검색하고 조건에 맞는 프로젝트를 비교하거나 저장하는 화면을 모은다.
 * 이 파일은 맞춤 추천과 북마크를 같은 목록에 표시하되 각 화면의 제목과 안내 문구를 구분한다.
 */

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';

import { AccessGate } from '@/components/common/AccessGate';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';

import type { Project } from '../project.types';
import { ProjectList } from './ProjectList';

type Collection = 'recommendations' | 'bookmarks';

/** 요청이 실패하면 재시도 버튼을 제공하고 북마크나 추천 항목이 없으면 공고 탐색으로 안내한다. */
function CollectionList({ userId, collection }: { userId: string; collection: Collection }) {
  // 서버는 로그인 세션으로 회원을 찾는다. 브라우저에서는 회원과 목록 종류에 따라 조회 결과를 나눈다.
  const {
    data: projects,
    error,
    refetch,
  } = useQuery({ queryKey: [collection, userId], queryFn: () => api<Project[]>('/me/' + collection) });
  if (error) return <ErrorMessage message={error.message} onRetry={() => refetch()} />;
  if (!projects) return <LoadingSkeleton />;
  if (!projects.length)
    return (
      <EmptyState
        title={collection === 'bookmarks' ? '저장한 프로젝트가 없습니다' : '추천할 프로젝트가 없습니다'}
        action={
          <Button asChild>
            <Link href="/projects">프로젝트 찾기</Link>
          </Button>
        }
      />
    );
  return <ProjectList items={projects} />;
}

/** 로그인을 확인한 회원의 ID를 목록에 넘긴다. 추천 화면에는 추천 기준과 내 프로필로 가는 링크를 덧붙인다. */
export function SavedProjects({ collection }: { collection: Collection }) {
  const recommended = collection === 'recommendations';
  return (
    <main className="wrap pt-10">
      <h1 className="mb-5 text-3xl font-bold">{recommended ? '맞춤 추천' : '관심 프로젝트'}</h1>
      {recommended && (
        <p className="mb-6 text-slate-600">
          <Link href="/me/profile" className="font-semibold text-primary">
            내 프로필
          </Link>
          의 분야, 기술, 경력, 시간당 단가에 맞는 모집 공고를 먼저 보여드려요. 이미 지원한 공고는
          제외됩니다.
        </p>
      )}
      <AccessGate role="FREELANCER">
        {(me) => <CollectionList userId={me.id} collection={collection} />}
      </AccessGate>
    </main>
  );
}
