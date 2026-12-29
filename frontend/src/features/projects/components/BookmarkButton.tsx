'use client';

/*
 * features/projects/components 폴더는 공고를 검색하고 조건에 맞는 프로젝트를 비교하거나 저장하는 화면을 모은다.
 * 이 파일은 로그인 상태를 확인한 뒤 관심 공고 저장·해제 또는 로그인 후 돌아올 경로를 처리한다.
 */

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bookmark, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { useMe } from '@/features/auth/useMe';
import { api } from '@/lib/api';

import type { Project } from '../project.types';

/** 회원 조회에 실패하면 다시 확인할 수 있게 한다. 작성자와 프로필이 없는 회원에게는 버튼을 숨긴다. */
export function BookmarkButton({ project }: { project: Project }) {
  const { data: me, isPending, isFetching, error, refetch } = useMe();
  const queryClient = useQueryClient();
  const router = useRouter();
  const saved = project.isBookmarked;
  const toggle = useMutation({
    // 현재 저장 여부에 따라 명시적으로 추가하거나 삭제해 같은 요청을 반복해도 상태가 뒤집히지 않게 한다.
    mutationFn: () => api('/bookmarks/' + project.id, { method: saved ? 'DELETE' : 'PUT' }),
    // 탐색·상세·연관 공고는 projects에 속한다. 북마크와 추천 목록까지 갱신해야 어디서든 같은 표시가 보인다.
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        // 회원과 검색 조건이 달라도 같은 공고를 담을 수 있어 조회 키의 첫 항목만 검사한다.
        predicate: (q) => ['projects', 'bookmarks', 'recommendations'].includes(String(q.queryKey[0])),
      });
      toast.success(saved ? '저장을 해제했습니다.' : '관심 프로젝트에 저장했습니다.');
    },
    // 저장에 실패하면 북마크가 바뀌었다고 표시하지 않고 서버가 알려준 이유를 보여준다.
    onError: (e) => toast.error(e.message),
  });
  if (me && (!me.profile || project.ownerId === me.id)) return null;
  const label = saved ? '북마크 해제' : '북마크 추가';
  // 다른 탭에서 계정이 바뀌었을 수 있어 첫 조회와 재확인 중에는 저장이나 로그인 이동을 막는다.
  const checkingSession = isPending || isFetching;
  return (
    <button
      type="button"
      aria-label={error ? '회원 정보 다시 확인' : label}
      title={error ? '회원 정보를 확인하지 못했어요. 눌러서 다시 확인하세요.' : undefined}
      aria-pressed={error ? undefined : saved}
      className="relative z-10 grid size-9 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-blue-50 hover:text-primary disabled:opacity-50"
      disabled={checkingSession || toggle.isPending}
      onClick={(e) => {
        // 북마크를 누른 동작이 카드의 상세 화면 이동까지 일으키지 않도록 분리한다.
        e.preventDefault();
        e.stopPropagation();
        // 통신 실패는 비회원이라는 뜻이 아니므로 회원 정보만 다시 요청한다.
        if (error) {
          void refetch();
          return;
        }
        // 비회원은 로그인 후 현재 검색 조건으로 돌아올 수 있게 한다.
        if (me === null) {
          router.push('/sign-in?next=' + encodeURIComponent(location.pathname + location.search));
          return;
        }
        toggle.mutate();
      }}
    >
      {error ? (
        <RefreshCw aria-hidden className="size-5" />
      ) : (
        <Bookmark
          strokeWidth={1.75}
          className={saved ? 'size-[21px] fill-primary text-primary' : 'size-[21px]'}
        />
      )}
    </button>
  );
}
