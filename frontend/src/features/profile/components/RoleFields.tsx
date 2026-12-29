/*
 * features/profile/components 폴더는 회원이 공개 프로필을 살펴보고 자신의 정보와 포트폴리오를 관리하는 화면을 모은다.
 * 이 파일은 활동에 따라 달라지는 프로필 입력란과 각 항목의 오류 메시지를 관리한다.
 */

import { type FieldErrors, type UseFormReturn, useWatch } from 'react-hook-form';

import { FormField } from '@/components/common/FormField';
import { CATEGORIES } from '@/constants/projects';

import { industries } from '../profile.fields';
import type { ProfileFields, ProfileValues } from '../profile.schema';

type Props = Pick<UseFormReturn<ProfileFields, unknown, ProfileValues>, 'register' | 'control'> & {
  freelancer: boolean;
  errors: FieldErrors<ProfileFields>;
};

/** 프리랜서는 분야·경력·단가를, 의뢰인은 회사·사업 분야·웹사이트를 입력한다. 사업 분야가 ‘기타’일 때만 직접 입력란을 연다. */
export function RoleFields({ freelancer, register, control, errors }: Props) {
  const industry = useWatch({ control, name: 'industry' });
  if (freelancer)
    return (
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField label="활동 카테고리" error={errors.category?.message}>
          <input
            className="field"
            list="profile-categories"
            maxLength={40}
            {...register('category')}
            placeholder="선택 또는 직접 입력"
          />
          <datalist id="profile-categories">
            {CATEGORIES.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </FormField>
        <FormField
          label="경력 연수"
          hint="신입은 0년을 입력해 주세요."
          error={errors.yearsExperience?.message}
        >
          <input className="field" type="number" min="0" max="100" {...register('yearsExperience')} />
        </FormField>
        <FormField label="시간당 단가 (원)" error={errors.hourlyRate?.message}>
          <input className="field" type="number" min="1" max="1000000000" {...register('hourlyRate')} />
        </FormField>
      </div>
    );
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          label="회사명"
          hint="개인 의뢰인은 ‘개인’으로 입력하세요."
          error={errors.companyName?.message}
        >
          <input className="field" maxLength={100} {...register('companyName')} />
        </FormField>
        <FormField label="사업 분야" error={errors.industry?.message}>
          <select className="field" {...register('industry')}>
            <option value="">분야 선택</option>
            {[...industries, '기타'].map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </FormField>
      </div>
      {industry === '기타' && (
        <FormField label="사업 분야 직접 입력" error={errors.otherIndustry?.message}>
          <input className="field" maxLength={80} {...register('otherIndustry')} />
        </FormField>
      )}
      <FormField label="웹사이트 (선택)" error={errors.website?.message}>
        <input
          className="field"
          type="url"
          maxLength={2000}
          placeholder="https://"
          {...register('website')}
        />
      </FormField>
    </>
  );
}
