/*
 * features/projects/manage 폴더는 공고의 작성과 수정부터 게시, 지원 현황 확인과 모집 마감까지 담당한다.
 * 이 파일은 공고의 기본 정보, 예산과 일정, 기술과 경력 입력란을 단계별로 배치한다.
 */

import type { UseFormReturn } from 'react-hook-form';

import { FormField } from '@/components/common/FormField';
import { CATEGORIES } from '@/constants/projects';

import type { ProjectFields } from './project.schema';

/** 선택 입력란을 비웠을 때는 null을 반환해 실제로 입력한 경력 0년과 구분한다. */
const optionalNumber = (value: string | number | null) =>
  value === '' || value === null ? null : Number(value);

/** 이전 단계의 입력란은 숨겨 값을 유지한다. 모집이 시작되면 시작일을, 지원 이력이 있으면 예산과 마감일을 읽기 전용으로 표시한다. */
export function ProjectInputs({
  form,
  isDraft,
  termsLocked,
  step,
  alreadyOpen,
}: {
  form: UseFormReturn<ProjectFields>;
  isDraft: boolean;
  termsLocked: boolean;
  step: number;
  alreadyOpen: boolean;
}) {
  const {
    register,
    formState: { errors },
  } = form;
  return (
    <div className="space-y-5">
      <section hidden={step !== 0} className="panel space-y-6 p-5 sm:p-8">
        <h2 className="text-xl font-bold tracking-tight">기본 정보</h2>
        <FormField label="프로젝트 제목" error={errors.title?.message}>
          <input
            className="field"
            {...register('title')}
            maxLength={120}
            placeholder="예) 지역 상점을 위한 모바일 예약 서비스 개발"
          />
        </FormField>
        <FormField label="분야" error={errors.category?.message}>
          <select className="field" {...register('category')}>
            <option value="" disabled>
              프로젝트 분야를 선택해 주세요
            </option>
            {CATEGORIES.map((category) => (
              <option key={category}>{category}</option>
            ))}
          </select>
        </FormField>
        <FormField
          label="프로젝트 설명"
          error={errors.description?.message}
          hint="개인 연락처나 민감한 정보는 제외해 주세요."
        >
          <textarea
            className="field min-h-48 resize-y leading-7"
            {...register('description')}
            maxLength={10000}
            rows={8}
            placeholder="프로젝트 배경과 목표, 필요한 작업, 준비된 자료와 원하는 결과물을 적어 주세요."
          />
        </FormField>
      </section>
      <section hidden={step !== 1} className="panel space-y-6 p-5 sm:p-8">
        <h2 className="text-xl font-bold tracking-tight">예산과 일정</h2>
        {termsLocked && (
          <p className="text-sm text-slate-600">
            지원 이력이 있어 예산과 지원 마감일은 변경할 수 없어요.
          </p>
        )}
        <FormField
          label="예산 (원)"
          error={errors.budget?.message}
          hint={
            isDraft
              ? '미정일 때는 0원으로 초안을 저장할 수 있어요.'
              : '의뢰하려는 전체 작업의 금액을 입력해 주세요.'
          }
        >
          <input
            className="field"
            type="number"
            inputMode="numeric"
            min={0}
            readOnly={termsLocked}
            {...register('budget', { valueAsNumber: true })}
          />
        </FormField>
        <div className="grid gap-6 sm:grid-cols-2">
          <FormField
            label="모집 시작일 (선택)"
            hint={
              alreadyOpen
                ? '이미 모집을 시작했어요.'
                : '미지정·오늘은 즉시 시작하고, 미래 날짜는 한국 시간 자정에 시작해요.'
            }
            error={errors.startsAt?.message}
          >
            <input className="field" type="date" readOnly={alreadyOpen} {...register('startsAt')} />
          </FormField>
          <FormField
            label="지원 마감일"
            hint="선택한 날짜의 밤 11시 59분에 마감해요. (한국 시간)"
            error={errors.deadline?.message}
          >
            <input className="field" type="date" readOnly={termsLocked} {...register('deadline')} />
          </FormField>
          <FormField label="예상 작업 기간 (일)" error={errors.duration?.message}>
            <input
              className="field"
              type="number"
              inputMode="numeric"
              min={1}
              {...register('duration', { valueAsNumber: true })}
            />
          </FormField>
          <FormField
            label="예상 투입 시간 (선택)"
            hint="총 작업 시간을 입력하면 추천 시 시간당 단가와 비교해요."
            error={errors.estimatedHours?.message}
          >
            <input
              className="field"
              type="number"
              min={1}
              max={87600}
              inputMode="numeric"
              {...register('estimatedHours', { setValueAs: optionalNumber })}
            />
          </FormField>
        </div>
      </section>
      <section hidden={step !== 2} className="panel space-y-6 p-5 sm:p-8">
        <h2 className="text-xl font-bold tracking-tight">기술과 경력</h2>
        <FormField
          label="필요 기술 (선택)"
          hint="쉼표로 구분하여 최대 20개까지 입력해 주세요."
          error={errors.skills?.message}
        >
          <input className="field" {...register('skills')} placeholder="예) React, TypeScript, Figma" />
        </FormField>
        <FormField
          label="희망 경력 (년, 선택)"
          hint="추천에만 활용하며 지원을 제한하지 않아요."
          error={errors.minExperienceYears?.message}
        >
          <input
            className="field"
            type="number"
            min={0}
            max={80}
            inputMode="numeric"
            {...register('minExperienceYears', { setValueAs: optionalNumber })}
          />
        </FormField>
      </section>
    </div>
  );
}
