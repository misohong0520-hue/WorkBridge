/*
 * features/contract-reviews/components 폴더는 완료한 계약에서 거래 상대를 평가하고 양측이 남긴 후기를 보여 준다.
 * 이 파일은 계약 후기와 개인 거래 후기에서 공통으로 사용하는 별점과 본문 입력을 관리한다.
 */

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Button } from '@/components/ui/button';

const ratings = ['1', '2', '3', '4', '5'] as const;
const reviewSchema = z.object({
  rating: z.enum(ratings),
  tags: z.array(z.string()).optional(),
  comment: z.string().trim().min(2).max(1000),
});

type Props = {
  busy: boolean;
  error?: string;
  submitLabel: string;
  tags?: string[];
  onSubmit: (review: { rating: number; comment: string; tags?: string[] }) => void;
};

/** 별점 1~5점과 공백을 정리한 후기 2~1,000자를 검사한다. 평가 항목을 받았을 때만 선택 가능한 태그를 보여 준다. */
export function ReviewForm({ busy, error, submitLabel, tags, onSubmit }: Props) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof reviewSchema>>({
    resolver: zodResolver(reviewSchema),
    defaultValues: { tags: [] },
  });
  /**
   * 라디오 버튼의 값은 문자열이다. 검증을 마친 별점만 서버에서 쓰는 숫자로 변환한다.
   * 계약 후기와 개인 거래 후기는 등록 경로가 다르므로 실제 저장은 상위 화면에 맡긴다.
   */
  const submit = handleSubmit((values) => onSubmit({ ...values, rating: Number(values.rating) }));
  return (
    <form noValidate className="space-y-4" onSubmit={submit}>
      <fieldset>
        <legend className="mb-2 font-semibold">{tags ? '이번 협업은 어땠나요?' : '별점'}</legend>
        <div className="flex flex-wrap gap-2">
          {ratings.map((value) => (
            <label
              key={value}
              className="flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 has-checked:border-blue-500 has-checked:bg-blue-50"
            >
              <input type="radio" value={value} {...register('rating')} />
              {value}점
            </label>
          ))}
        </div>
        {errors.rating && (
          <p role="alert" className="text-red-700">
            별점을 선택해 주세요.
          </p>
        )}
      </fieldset>
      {tags && (
        <fieldset>
          <legend className="mb-2 font-semibold">좋았던 점 (선택)</legend>
          <div className="flex flex-wrap gap-2">
            {tags.map((tag) => (
              <label
                key={tag}
                className="flex cursor-pointer items-center gap-2 rounded-full border px-3 py-2 has-checked:border-blue-500 has-checked:bg-blue-50"
              >
                <input type="checkbox" value={tag} {...register('tags')} />
                {tag}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <label className="block">
        후기 내용
        <textarea
          className="field mt-2 min-h-24"
          {...register('comment')}
          placeholder={
            tags ? '상대방과 협업한 경험을 남겨 주세요.' : '거래하면서 느낀 점을 적어 주세요.'
          }
          maxLength={1000}
        />
      </label>
      {errors.comment && (
        <p role="alert" className="text-red-700">
          후기를 2자 이상 작성해 주세요.
        </p>
      )}
      {errors.tags && <p role="alert">평가 태그를 다시 선택해 주세요.</p>}
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      <Button disabled={busy}>{submitLabel}</Button>
    </form>
  );
}
