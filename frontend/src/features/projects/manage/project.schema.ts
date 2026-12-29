/*
 * features/projects/manage 폴더는 공고의 작성과 수정부터 게시, 지원 현황 확인과 모집 마감까지 담당한다.
 * 이 파일은 단계별 입력을 검사하고 한국 날짜와 기술 목록을 API 형식으로 변환한 뒤 게시 요건을 확인한다.
 */

import { z } from 'zod';

import type { Project } from '@/features/projects/project.types';

import type { ProjectInput } from './project.api';
import { formatDeadlineInput } from './project.format';

const maxBudget = 1_000_000_000;

export const durationSchema = z
  .number({ error: '기간을 입력해 주세요.' })
  .int('일 단위로 입력해 주세요.')
  .min(1, '1일 이상 입력해 주세요.')
  .max(3650, '최대 3,650일까지 입력할 수 있어요.');

export const budgetSchema = z
  .number({ error: '금액을 입력해 주세요.' })
  .int('원 단위로 입력해 주세요.')
  .min(0, '0원 이상 입력해 주세요.')
  .max(maxBudget, '최대 10억 원까지 입력할 수 있어요.');

/** 쉼표와 줄바꿈으로 기술을 나누고 빈 값을 뺀다. 대소문자만 다르면 처음 나온 순서를 유지하면서 마지막 표기를 쓴다. */
export function parseSkills(value: string) {
  const skills = value
    .split(/[,，\n]/)
    .map((skill) => skill.trim())
    .filter(Boolean);
  // 예를 들어 React, Vue, react를 넣으면 react, Vue가 남는다. 같은 키를 다시 저장해도 Map에서 처음 위치는 바뀌지 않는다.
  return Array.from(new Map(skills.map((skill) => [skill.toLowerCase(), skill])).values());
}

/** 초안 저장에도 필요한 필드와 값의 범위를 검사하고, 모집 시작일보다 이른 마감일은 마감일 입력란에 오류로 표시한다. */
export const projectSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, '제목을 입력해 주세요.')
      .max(120, '제목은 120자 이내로 작성해 주세요.'),
    category: z.string().trim().min(1, '분야를 선택해 주세요.').max(40),
    description: z
      .string()
      .trim()
      .min(1, '프로젝트 내용을 입력해 주세요.')
      .max(10000, '10,000자까지 입력할 수 있어요.'),
    skills: z
      .string()
      .refine((value) => parseSkills(value).length <= 20, '최대 20개까지 입력할 수 있어요.')
      .refine(
        (value) => parseSkills(value).every((skill) => skill.length <= 40),
        '각 기술은 40자까지 입력할 수 있어요.',
      ),
    budget: budgetSchema,
    duration: durationSchema,
    startsAt: z.union([z.iso.date({ error: '시작일을 확인해 주세요.' }), z.literal('')]).optional(),
    // nullable은 사용자가 값을 지운 경우의 null을, optional은 해당 항목 자체가 없는 경우를 허용한다.
    minExperienceYears: z
      .int('경력은 정수로 입력해 주세요.')
      .min(0, '0년 이상 입력해 주세요.')
      .max(80, '80년 이내로 입력해 주세요.')
      .nullable()
      .optional(),
    estimatedHours: z
      .int('시간은 정수로 입력해 주세요.')
      .min(1, '1시간 이상 입력해 주세요.')
      .max(87600, '87,600시간 이내로 입력해 주세요.')
      .nullable()
      .optional(),
    deadline: z.iso.date({ error: '마감일을 선택해 주세요.' }),
  })
  .refine(({ startsAt, deadline }) => !startsAt || !deadline || startsAt <= deadline, {
    path: ['deadline'],
    message: '마감일은 모집 시작일과 같거나 이후여야 해요.',
  });

export type ProjectFields = z.infer<typeof projectSchema>;

/** 기존 공고의 기술과 날짜를 폼에서 편집할 수 있게 바꾼다. 새 공고에는 예산 0원과 작업 기간 30일을 기본값으로 둔다. */
export function getFormValues(project?: Project): ProjectFields {
  return {
    title: project?.title ?? '',
    category: project?.category ?? '',
    description: project?.description ?? '',
    skills: project?.skills.join(', ') ?? '',
    budget: project?.budget ?? 0,
    duration: project?.duration ?? 30,
    startsAt: project?.startsAt ? formatDeadlineInput(new Date(project.startsAt)) : '',
    minExperienceYears: project?.minExperienceYears ?? null,
    estimatedHours: project?.estimatedHours ?? null,
    deadline: project ? formatDeadlineInput(new Date(project.deadline)) : '',
  };
}

/** 모집 시작일은 한국 시각 자정으로 바꾼다. 마감 날짜가 그대로라면 입력란에 보이지 않는 원래 시각까지 보존한다. */
export function toProjectInput(values: ProjectFields, original?: Project): ProjectInput {
  const hasOriginalDeadline =
    original && formatDeadlineInput(new Date(original.deadline)) === values.deadline;
  // 날짜만 입력하므로 신규 마감은 한국 시간 기준 해당 일의 마지막으로 둔다.
  const deadline = hasOriginalDeadline
    ? original.deadline
    : new Date(`${values.deadline}T23:59:59.999+09:00`).toISOString();
  const startsAt = values.startsAt ? new Date(values.startsAt + 'T00:00:00+09:00').toISOString() : null;
  return { ...values, skills: parseSkills(values.skills), deadline, startsAt };
}

/**
 * 초안은 예산을 정하지 않아도 저장할 수 있다. 게시하거나 이미 게시한 공고를 수정할 때만 검사한다.
 * 예산이 1원 미만이거나 마감 시각에 도달했다면 고쳐야 할 첫 항목과 안내 문구를, 게시 가능하면 null을 반환한다.
 */
export function getPublishingError(input: Pick<ProjectInput, 'budget' | 'deadline'>, now = Date.now()) {
  if (input.budget < 1) {
    return { field: 'budget', message: '모집할 때는 1원 이상의 예산이 필요해요.' } as const;
  }
  if (Date.parse(input.deadline) <= now) {
    return { field: 'deadline', message: '아직 지나지 않은 마감일을 선택해 주세요.' } as const;
  }
  return null;
}
