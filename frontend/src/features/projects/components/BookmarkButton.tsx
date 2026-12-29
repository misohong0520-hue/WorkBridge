'use client';

/*
 * features/projects/components 폴더는 공고를 검색하고 조건에 맞는 프로젝트를 비교하거나 저장하는 화면을 모은다.
 * 이 파일은 관심 공고를 저장하거나 해제하는 버튼과 로그인 후 돌아올 경로를 관리한다.
 */

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bookmark } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { useMe } from '@/features/auth/useMe';
import { api } from '@/lib/api';

import type { Project } from '../project.types';

/** 작성자 본인이거나 프로필이 없는 회원에게는 버튼을 숨긴다. 비회원은 현재 검색 조건을 담은 복귀 주소와 함께 로그인으로 보낸다. */
export function BookmarkButton({ project }: { project: Project }) {
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const router = useRouter();
  const saved = project.isBookmarked;
  const toggle = useMutation({
    // 현재 저장 여부에 따라 명시적으로 추가하거나 삭제해 같은 요청을 반복해도 상태가 뒤집히지 않게 한다.
    mutationFn: () => api('/bookmarks/' + project.id, { method: saved ? 'DELETE' : 'PUT' }),
    // 같은 공고가 탐색, 상세, 북마크, 추천 화면에 함께 보일 수 있어 네 곳의 저장 표시를 갱신한다.
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        // 회원과 검색 조건이 달라도 같은 공고를 담을 수 있어 조회 키의 첫 항목만 검사한다.
        predicate: (q) =>
          ['projects', 'project', 'bookmarks', 'recommendations'].includes(String(q.queryKey[0])),
      });
      toast.success(saved ? '저장을 해제했습니다.' : '관심 프로젝트에 저장했습니다.');
    },
    // 저장에 실패하면 북마크가 바뀌었다고 표시하지 않고 서버가 알려준 이유를 보여준다.
    onError: (e) => toast.error(e.message),
  });
  if (me && (!me.profile || project.ownerId === me.id)) return null;
  return (
    <button
      type="button"
      aria-label={saved ? '북마크 해제' : '북마크 추가'}
      aria-pressed={saved}
      className="hover:text-primary relative z-10 grid size-9 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-blue-50"
      disabled={toggle.isPending}
      onClick={(e) => {
        // 북마크를 누른 동작이 카드의 상세 화면 이동까지 일으키지 않도록 분리한다.
        e.preventDefault();
        e.stopPropagation();
        if (!me) {
          router.push('/sign-in?next=' + encodeURIComponent(location.pathname + location.search));
          return;
        }
        toggle.mutate();
      }}
    >
      <Bookmark
        strokeWidth={1.75}
        className={saved ? 'fill-primary text-primary size-[21px]' : 'size-[21px]'}
      />
    </button>
  );
}
