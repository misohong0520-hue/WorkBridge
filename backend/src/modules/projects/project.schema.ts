/*
 * modules/projects 폴더는 공고 작성과 게시, 모집 일정 관리, 검색·조회와 마감 처리를 담당한다.
 * 이 파일은 공고 작성·수정과 목록 검색의 입력 형식을 정하고 시작일, 기술 이름, 숫자와 기간 조건을 정리한다.
 */

import { z } from 'zod';

export const MAX_BUDGET = 1_000_000_000;
export const duration = z.int().min(1).max(3650);
export const resourceId = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const label = z.string().trim().min(1).max(40);

/** 날짜만 받으면 그날을, 시각까지 받으면 한국 시각으로 환산한 날짜를 기준으로 자정에 해당하는 Date를 반환한다. */
export function startOfKoreanDay(date: string) {
  // 예를 들어 UTC 12월 1일 16시는 한국의 12월 2일 1시다. 한국 날짜를 구하기 위해 9시간을 더한 뒤 날짜 부분만 꺼낸다.
  const day =
    date.length === 10 ? date : new Date(Date.parse(date) + 9 * 3_600_000).toISOString().slice(0, 10);
  return new Date(day + 'T00:00:00+09:00');
}

const startsAt = z
  .union([z.iso.date(), z.iso.datetime({ offset: true })])
  .transform(startOfKoreanDay)
  .nullable()
  .optional();

/** 대소문자만 다른 기술은 한 항목으로 합친다. 목록 순서는 처음 등장한 위치를 유지하고 이름 표기는 마지막 입력을 따른다. */
function deduplicateSkills(skills: string[]) {
  // Map은 같은 키에 새 값을 넣어도 순서가 유지된다. React, Vue, REACT 순으로 입력하면 REACT, Vue가 남는다.
  const names = new Map(skills.map((skill) => [skill.toLowerCase(), skill]));
  return [...names.values()];
}

// 초안은 예산이 0원이어도 저장할 수 있다. 게시할 때는 별도로 최소 예산과 마감 시각을 검사한다.
export const createProjectSchema = z.strictObject({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(10_000),
  category: label,
  skills: z.array(label).max(20).transform(deduplicateSkills).default([]),
  budget: z.int().min(0).max(MAX_BUDGET),
  deadline: z.iso.datetime({ offset: true }).pipe(z.coerce.date()),
  startsAt,
  minExperienceYears: z.int().min(0).max(80).nullable().optional(),
  estimatedHours: z.int().min(1).max(87600).nullable().optional(),
  duration,
});

// 수정에서 기술 목록을 생략하면 기존 값을 유지한다. 버전만 전달하고 바꿀 내용이 없는 요청은 거부한다.
export const updateProjectSchema = createProjectSchema
  .omit({ skills: true })
  .partial()
  .extend({
    skills: z.array(label).max(20).transform(deduplicateSkills).optional(),
    version: z.int().positive().optional(),
  })
  .refine(
    (input) => Object.keys(input).some((key) => key !== 'version'),
    '수정할 내용을 입력해 주세요.',
  );

// 공백만 남은 예산 조건도 숫자 0으로 변환되기 전에 제외한다. 직접 입력한 0은 그대로 비교한다.
const budgetFilter = z.preprocess(
  (value) => (typeof value === 'string' && !value.trim() ? undefined : value),
  z.coerce.number().int().min(0).max(MAX_BUDGET).optional(),
);
// 기본 목록은 모집 중인 공고를 최신순으로 최대 10건씩 보여 준다. 범위 양끝을 모두 입력하면 순서도 검사한다.
export const projectQuerySchema = z
  .object({
    search: z.string().trim().max(200).optional(),
    category: z.string().trim().max(40).optional(),
    skill: z.string().trim().max(40).optional(),
    minBudget: budgetFilter,
    maxBudget: budgetFilter,
    status: z
      .enum(['SCHEDULED', 'OPEN', 'CLOSED', 'MATCHED', 'IN_PROGRESS', 'COMPLETED', 'ALL'])
      .default('OPEN'),
    deadlineFrom: z.iso.date().optional(),
    deadlineTo: z.iso.date().optional(),
    sort: z.enum(['latest', 'deadline', 'budget']).default('latest'),
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(10).default(10),
  })
  .refine(
    ({ deadlineFrom, deadlineTo }) => !deadlineFrom || !deadlineTo || deadlineFrom <= deadlineTo,
    '마감일 범위를 확인해 주세요.',
  )
  .refine(
    ({ minBudget, maxBudget }) =>
      minBudget === undefined || maxBudget === undefined || minBudget <= maxBudget,
    '최소 예산이 최대 예산보다 큽니다.',
  );

export type ProjectInput = z.output<typeof createProjectSchema>;
export type ProjectUpdate = z.output<typeof updateProjectSchema>;
export type ProjectQuery = z.output<typeof projectQuerySchema>;
