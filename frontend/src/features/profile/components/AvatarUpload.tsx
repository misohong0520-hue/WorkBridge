/*
 * features/profile/components 폴더는 회원이 공개 프로필을 살펴보고 자신의 정보와 포트폴리오를 관리하는 화면을 모은다.
 * 이 파일은 사진을 선택하면 곧바로 업로드하고 저장한 사진이 내 프로필과 검색 목록에 반영되도록 한다.
 */

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { FormField } from '@/components/common/FormField';
import { api } from '@/lib/api';
import { useHealth } from '@/lib/useHealth';

/** 서버에서 업로드를 허용할 때만 사진 선택란을 표시하고 전송 중에는 다시 선택할 수 없게 한다. */
export function AvatarUpload() {
  const client = useQueryClient();
  const router = useRouter();
  const { data: health } = useHealth();
  const save = useMutation({
    // 비어 있거나 5MB를 초과하는 파일은 전송 전에 걸러 낸다.
    mutationFn: (file: File) => {
      if (!file.size || file.size > 5 * 1024 * 1024)
        throw new Error('크기가 5MB 이하인 사진을 선택하세요.');
      // 사진은 문자열로 바꾸지 않고 FormData에 담는다. 서버가 file이라는 이름으로 원본 파일을 읽는다.
      const body = new FormData();
      body.set('file', file);
      return api('/me/avatar', { method: 'POST', body });
    },
    // 사진이 바뀌면 내 정보와 공개 목록, 서버가 렌더링한 화면에도 새 이미지가 필요하다.
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['me'] });
      await client.invalidateQueries({ queryKey: ['freelancers'] });
      toast.success('프로필 사진을 저장했습니다.');
      router.refresh();
    },
  });
  if (!health?.uploadEnabled) return null;
  return (
    <div className="mb-5">
      <FormField
        label="프로필 사진 (선택)"
        hint="5MB 이내의 PNG, JPG, WebP 사진을 선택하면 바로 교체됩니다."
        error={save.error?.message}
      >
        <input
          className="field max-w-full truncate"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          disabled={save.isPending}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            // 같은 파일로 다시 시도해도 변경 이벤트가 발생하도록 선택값을 비운다.
            event.currentTarget.value = '';
            if (file) save.mutate(file);
          }}
        />
      </FormField>
      {save.isPending && <p role="status">사진 업로드 중…</p>}
    </div>
  );
}
