/*
 * features/profile/components 폴더는 회원이 공개 프로필을 살펴보고 자신의 정보와 포트폴리오를 관리하는 화면을 모은다.
 * 이 파일은 저장된 프로필을 폼에 불러오고 선택한 활동에 해당하는 정보만 검증 결과에서 골라 저장한다.
 */

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';

import { FormField } from '@/components/common/FormField';
import { Button } from '@/components/ui/button';
import type { Me } from '@/features/auth/useMe';

import { useUpdateProfile } from '../hooks/useProfileActions';
import { profilePayload, type ProfileSection, toFields } from '../profile.fields';
import { profileEditorSchema, type ProfileFields, type ProfileValues } from '../profile.schema';
import { RoleFields } from './RoleFields';

type Profile = NonNullable<Me['profile']>;

/** 공통 소개 아래에 편집할 활동의 입력란을 배치하고, 저장할 변경이 있을 때만 제출 버튼을 활성화한다. */
export function ProfileForm({ profile, section }: { profile: Profile; section: ProfileSection }) {
  // BOTH에서는 두 종류의 항목을 모두 그린다. 한 활동만 편집할 때는 숨긴 쪽 정보가 저장 요청에 포함되지 않는다.
  const freelancer = section !== 'CLIENT';
  const both = section === 'BOTH';
  const save = useUpdateProfile();
  const {
    register,
    control,
    setValue,
    getValues,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<ProfileFields, unknown, ProfileValues>({
    defaultValues: toFields(profile),
    resolver: zodResolver(profileEditorSchema),
  });

  /** 검증을 통과한 입력값 중 현재 편집하고 있는 프로필 영역의 항목만 서버에 전달한다. */
  const submit = handleSubmit((values) => {
    // 서버가 저장한 값을 새 기준으로 삼아 다음 편집에서 바뀐 항목만 변경된 것으로 표시한다.
    save.mutate(profilePayload(values, section), { onSuccess: (saved) => reset(toFields(saved)) });
  });

  return (
    <form onSubmit={submit} noValidate>
      <fieldset className="space-y-5" disabled={save.isPending}>
        <p className="rounded-xl bg-blue-50 p-4 text-sm leading-6 text-blue-800">
          이름과 사진, 자기소개는 공개 프로필에 함께 표시됩니다. 연락처 등 개인정보는 입력하지 마세요.
          {section !== 'FREELANCER' && (
            <span className="block">회사명과 사업 분야를 저장하면 의뢰인 프로필에 공개됩니다.</span>
          )}
          {freelancer && (
            <span className="block">
              활동 카테고리와 보유 기술을 저장하면 프리랜서 찾기에 공개됩니다.
            </span>
          )}
        </p>
        <FormField
          label={freelancer ? '자기소개' : '의뢰인 소개'}
          error={errors.bio?.message}
          hint="최대 1,000자"
        >
          <textarea
            rows={4}
            maxLength={1000}
            className="field"
            {...register('bio')}
            placeholder={
              freelancer
                ? '주로 맡는 작업과 강점을 알려 주세요.'
                : '사업 분야와 협업 방식을 알려 주세요.'
            }
          />
        </FormField>
        {section !== 'FREELANCER' && (
          <>
            {both && <h3 className="border-t pt-5 text-lg font-bold">의뢰인 정보</h3>}
            <RoleFields freelancer={false} control={control} register={register} errors={errors} />
          </>
        )}
        {freelancer && (
          <>
            {both && <h3 className="border-t pt-5 text-lg font-bold">프리랜서 정보</h3>}
            <RoleFields freelancer control={control} register={register} errors={errors} />
            <FormField
              label="보유 기술"
              error={errors.skills?.message}
              hint="쉼표로 구분해 최대 20개까지 입력하세요."
            >
              <input className="field" placeholder="React, TypeScript, Figma" {...register('skills')} />
            </FormField>
            <div className="flex flex-wrap gap-2">
              {['React', 'Next.js', 'TypeScript', 'Python', 'Figma', 'Photoshop', 'SQL'].map((skill) => (
                <Button
                  key={skill}
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    // 기존에 직접 입력한 기술 뒤에 선택한 기술을 붙이고, 키보드 입력 때처럼 검증과 변경 감지를 실행한다.
                    const raw = getValues('skills');
                    setValue('skills', [raw, skill].filter(Boolean).join(', '), {
                      shouldValidate: true,
                      shouldDirty: true,
                    });
                  }}
                >
                  + {skill}
                </Button>
              ))}
            </div>
            <FormField label="경력" error={errors.career?.message} hint="최대 2,000자">
              <textarea
                rows={5}
                maxLength={2000}
                className="field"
                {...register('career')}
                placeholder="최근 진행한 프로젝트, 맡은 역할과 성과를 적어 주세요."
              />
            </FormField>
          </>
        )}
        {save.error && (
          <p role="alert" className="form-error">
            {save.error.message}
          </p>
        )}
        <div className="flex justify-end">
          <Button type="submit" disabled={!isDirty || save.isPending}>
            {save.isPending ? '저장 중…' : '프로필 저장'}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
