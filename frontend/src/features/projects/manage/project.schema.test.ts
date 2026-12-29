/*
 * features/projects/manage 폴더는 공고의 작성과 수정부터 게시, 지원 현황 확인과 모집 마감까지 담당한다.
 * 이 파일은 초안과 게시 조건의 차이, 기술명 중복 제거, 한국 시각 기준 마감일 변환과 모집 종료 시점을 검사한다.
 */

import { describe, expect, it } from 'vitest';

import type { Project } from '../project.types';
import { formatProjectDate, isRecruiting } from './project.format';
import {
  getFormValues,
  getPublishingError,
  parseSkills,
  projectSchema,
  toProjectInput,
} from './project.schema';

const input = {
  title: ' 프로젝트 등록 ',
  category: '개발',
  description: '요청사항',
  duration: 30,
  budget: 0,
  deadline: '2030-03-01',
  skills: ' React, Vue , react, , CSS ',
};

// UTC와 한국의 날짜가 다르고 자정 직전도 아닌 시각을 골라 기존 마감 시각을 정확히 보존하는지 확인한다.
const project: Project = {
  ...toProjectInput(input),
  id: 'project',
  ownerId: 'owner',
  version: 2,
  status: 'DRAFT',
  createdAt: '2030-02-01T12:00:00.000Z',
  owner: { id: 'owner', name: '의뢰인', image: null },
  applicationCount: 0,
  isBookmarked: false,
  contractId: null,
  deadline: '2030-02-28T16:30:00.000Z',
};

describe('프로젝트 작성과 수정', () => {
  it('초안은 예산 0원을 허용하고 제목 앞뒤 공백을 제거한다', () => {
    expect(projectSchema.parse(input)).toMatchObject({ budget: 0, title: '프로젝트 등록' });
  });
  it('게시할 때는 예산이 있어야 하고 마감 시각에 도달하면 게시할 수 없다', () => {
    const draft = toProjectInput(input);
    // 마감 직전 1밀리초와 마감 순간을 같은 입력으로 비교해 게시 가능 시간이 끝나는 지점을 확인한다.
    const deadline = Date.parse(draft.deadline);
    expect(getPublishingError(draft, deadline - 1)?.field).toBe('budget');
    const ready = { ...draft, budget: 1 };
    expect(getPublishingError(ready, deadline - 1)).toBeNull();
    expect(getPublishingError(ready, deadline)?.field).toBe('deadline');
  });
  it('모집 중인 공고도 마감 시각 직전까지만 지원할 수 있다', () => {
    const open: Project = { ...project, status: 'OPEN', budget: 100_000 };
    const deadline = Date.parse(open.deadline);
    // 서버에서 모집 중으로 받은 공고도 화면을 보는 사이 마감될 수 있어 시각까지 비교한다.
    expect(isRecruiting(open, deadline - 1)).toBe(true);
    expect(isRecruiting(open, deadline)).toBe(false);
    expect(isRecruiting(open, deadline + 1)).toBe(false);
    expect(isRecruiting({ ...open, deadline: 'invalid' }, deadline - 1)).toBe(false);
    expect(formatProjectDate('invalid')).toBe('날짜 확인 필요');
    // 공고 주인이 일찍 닫은 경우에는 마감일이 남아 있어도 지원할 수 없다.
    expect(isRecruiting({ ...open, status: 'CLOSED' }, deadline - 1)).toBe(false);
  });
  it('기술 입력은 공백과 대소문자 중복을 제거한다', () => {
    expect(parseSkills(input.skills)).toEqual(['react', 'Vue', 'CSS']);
  });
  it('신규 공고는 선택한 날짜의 한국 시간 자정 직전으로 마감한다', () => {
    expect(toProjectInput(input).deadline).toBe('2030-03-01T14:59:59.999Z');
  });
  it('기존 날짜를 수정하지 않으면 원본 마감 시각을 유지한다', () => {
    const values = getFormValues(project);
    expect(values.deadline).toBe('2030-03-01');
    expect(toProjectInput(values, project).deadline).toBe(project.deadline);
  });
  it('마감일을 수정하면 새 날짜의 한국 시간 마감을 지정한다', () => {
    const next = { ...getFormValues(project), deadline: '2030-03-02' };
    expect(toProjectInput(next, project).deadline).toBe('2030-03-02T14:59:59.999Z');
  });
  it.each([
    { title: '  ' },
    { category: '' },
    { description: '   ' },
    { duration: 0 },
    { duration: 3651 },
    { budget: -1 },
    { budget: 1_000_000_001 },
    { deadline: '2030-02-29' },
    { skills: 'A'.repeat(41) },
    { skills: Array.from({ length: 21 }, (_, i) => i).join(',') },
  ])('빈 필드와 허용 범위를 벗어난 값을 거부한다 %#', (invalid) => {
    expect(projectSchema.safeParse({ ...input, ...invalid }).success).toBe(false);
  });
});
