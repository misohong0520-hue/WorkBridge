/*
 * features/profile/hooks 폴더는 프리랜서 검색과 내 프로필 변경을 서버 데이터 캐시와 연결한다.
 * 이 파일은 프로필과 포트폴리오를 저장한 뒤 변경 사항이 관련 화면에도 반영되도록 한다.
 */

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { addPortfolio, changeVisibility, updateProfile } from '../profile.api';

/** 회원 정보와 프리랜서 목록, 추천 결과를 함께 갱신하고 완료 메시지를 띄우는 함수를 돌려준다. */
function useRefreshProfile() {
  const queryClient = useQueryClient();
  const router = useRouter();
  // 지금은 갱신 함수를 만들어 반환한다. 아래 각 저장 요청의 onSuccess에서 성공 문구를 넘길 때 실제 갱신이 시작된다.
  return async (message: string) => {
    await Promise.all(
      ['me', 'freelancers', 'recommendations'].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      ),
    );
    // 위에서 브라우저의 조회 결과를 갱신했다. 서버에서 그려 주는 내용도 바뀔 수 있어 현재 경로를 다시 요청한다.
    router.refresh();
    toast.success(message);
  };
}

/** 수정한 프로필을 서버에 보내고 저장에 성공하면 관련 화면의 갱신을 요청한다. */
export function useUpdateProfile() {
  const refresh = useRefreshProfile();
  return useMutation({
    mutationFn: updateProfile,
    // 서버가 변경을 확정한 뒤 저장 안내를 표시하고 프로필을 갱신한다.
    onSuccess: () => refresh('프로필을 저장했습니다.'),
  });
}

/** 작업 등록을 요청하고 새 작업과 포트폴리오 개수가 다음 조회에 반영되도록 한다. */
export function useAddPortfolio() {
  const refresh = useRefreshProfile();
  return useMutation({
    mutationFn: addPortfolio,
    // 새로 등록한 작업물이 프로필에 보이도록 저장 후 다시 조회한다.
    onSuccess: () => refresh('포트폴리오를 등록했습니다.'),
  });
}

/** 서버가 확정한 공개 상태를 안내하고, 변경에 실패하면 오류 메시지를 표시한다. */
export function useChangeVisibility() {
  const refresh = useRefreshProfile();
  return useMutation({
    mutationFn: changeVisibility,
    // 버튼을 누르기 전 값 대신 서버에서 확정한 공개 범위로 안내한다.
    onSuccess: ({ isPublic }) =>
      refresh(isPublic ? '공개 프로필에 표시됩니다.' : '비공개로 변경했습니다.'),
    // 설정이 바뀌지 않은 이유를 알리고 성공 메시지를 표시하지 않는다.
    onError: (error) => toast.error(error.message),
  });
}
