/*
 * features/profile/components 폴더는 회원이 공개 프로필을 살펴보고 자신의 정보와 포트폴리오를 관리하는 화면을 모은다.
 * 이 파일은 링크 또는 파일로 작업을 등록하고 각 작업의 공개 여부를 선택할 수 있게 한다.
 */

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';

import { FormField } from '@/components/common/FormField';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';
import { useHealth } from '@/lib/useHealth';

import type { useAddPortfolio } from '../hooks/useProfileActions';
import { acceptedTypes, type PortfolioFields, portfolioFormSchema } from '../profile.schema';

type PortfolioFormProps = {
  add: ReturnType<typeof useAddPortfolio>;
  onSaved: () => void;
};

/** 서버가 돌려준 오류 상태와 등록 방식에 따라 재로그인, 파일 크기 확인, 링크 등록 등 해결 방법을 안내한다. */
function registrationError(error: Error, kind: PortfolioFields['kind']) {
  if (error instanceof ApiError) {
    if (error.status === 401) return '다시 로그인한 뒤 등록해 주세요.';
    if (error.status === 429) return '등록 요청이 많아요. 잠시 후 다시 시도해 주세요.';
    if (error.status === 413) return '5MB 이내의 파일을 선택해 주세요.';
    if (error.status === 400) return error.message;
  }
  return kind === 'file'
    ? '파일을 업로드하지 못했어요. 다시 시도하거나 작업 링크를 등록해 주세요.'
    : '작업을 등록하지 못했어요. 잠시 후 다시 시도해 주세요.';
}

/** 새 작업은 비공개로 시작한다. 파일 등록은 업로드 가능 여부를 확인한 뒤에만 허용하고 저장 성공을 부모에게 알린다. */
export function PortfolioForm({ add, onSaved }: PortfolioFormProps) {
  const health = useHealth();
  const canUpload = health.data?.uploadEnabled;
  const {
    register,
    control,
    setValue,
    handleSubmit,
    formState: { errors },
  } = useForm<PortfolioFields>({
    resolver: zodResolver(portfolioFormSchema),
    defaultValues: { title: '', kind: 'link', url: '', isPublic: false },
  });
  // 등록 방식만 지켜보다가 선택이 바뀌면 링크 입력란과 파일 선택란을 바꿔 보여 준다.
  const kind = useWatch({ control, name: 'kind' });
  const pendingLabel = kind === 'file' ? '파일 업로드 중…' : '등록 중…';

  return (
    <form
      noValidate
      className="mt-5 rounded-xl bg-slate-50 p-4 sm:p-5"
      onChange={() => {
        if (add.isError) add.reset();
      }}
      onSubmit={handleSubmit((values) => add.mutate(values, { onSuccess: onSaved }))}
    >
      <fieldset disabled={add.isPending} className="min-w-0 space-y-4">
        <FormField label="작업명" error={errors.title?.message}>
          <input
            className="field"
            maxLength={120}
            {...register('title')}
            placeholder="예) 온라인 스토어 리뉴얼"
          />
        </FormField>
        <div className="flex gap-6 text-sm font-medium" role="radiogroup" aria-label="포트폴리오 종류">
          <label className="flex items-center gap-2">
            <input type="radio" value="link" {...register('kind')} /> 링크
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" value="file" {...register('kind')} disabled={!canUpload} /> 파일
          </label>
        </div>
        {health.isPending && (
          <p role="status" className="text-sm text-slate-600">
            파일 업로드 가능 여부를 확인하고 있어요.
          </p>
        )}
        {!health.isPending && !canUpload && (
          <p className="text-sm text-slate-600" role="status">
            지금은 파일을 첨부할 수 없어요. 작업 링크로 등록해 주세요.
            <Button
              type="button"
              variant="link"
              size="sm"
              disabled={health.isFetching}
              onClick={() => health.refetch()}
            >
              {health.isFetching ? '확인 중…' : '업로드 가능 여부 다시 확인'}
            </Button>
          </p>
        )}
        <div hidden={kind !== 'link'}>
          <FormField label="작업 링크" error={errors.url?.message}>
            <input
              className="field"
              type="url"
              maxLength={2000}
              {...register('url')}
              placeholder="https://"
            />
          </FormField>
        </div>
        <div hidden={kind !== 'file'}>
          <FormField
            label="작업 파일"
            error={errors.file?.message}
            hint="PNG, JPG, WebP, PDF 파일 하나를 5MB까지 등록할 수 있어요."
          >
            <input
              className="field file:text-primary max-w-full min-w-0 truncate file:mr-3 file:font-semibold"
              type="file"
              accept={acceptedTypes}
              onChange={(event) => setValue('file', event.target.files?.[0], { shouldValidate: true })}
            />
          </FormField>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input className="size-4 accent-blue-600" type="checkbox" {...register('isPublic')} />
          {kind === 'file'
            ? '누구나 이 파일을 다운로드할 수 있도록 공개합니다.'
            : '누구나 이 작업을 볼 수 있도록 공개합니다.'}
        </label>
        {add.error && (
          <p className="form-error" role="alert">
            {registrationError(add.error, kind)}
          </p>
        )}
        <div className="flex justify-end">
          <Button
            type="submit"
            disabled={add.isPending || (kind === 'file' && !canUpload)}
            aria-live="polite"
          >
            {add.isPending ? pendingLabel : '포트폴리오 등록'}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
