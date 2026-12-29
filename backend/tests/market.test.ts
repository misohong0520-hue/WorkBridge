/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 공고와 지원 입력, 검색 조건을 검증하고 작성자나 게시 상태를 사용자가 지정하지 못하는지 확인한다.
 */

import { describe, expect, it } from 'vitest';

import { applicationSchema } from '../src/modules/applications/application.schema.js';
import { assertOpen, assertOwner, assertPublishable } from '../src/modules/projects/project.lock.js';
import {
  createProjectSchema,
  projectQuerySchema,
  updateProjectSchema,
} from '../src/modules/projects/project.schema.js';

const draft = {
  title: '쇼핑몰',
  description: '상품 목록과 장바구니 구현',
  category: '웹 개발',
  duration: 14,
  deadline: '2028-03-20T00:00:00.000Z',
  budget: 500000,
  skills: [' React ', 'React', 'Node.js'],
};

describe('공고 입력과 지원서 검증', () => {
  it('중복 태그를 줄이고 UTC 또는 오프셋이 있는 시간을 저장한다', () => {
    const project = createProjectSchema.parse({ ...draft, deadline: '2028-03-20T09:00:00+09:00' });
    expect(project.skills).toEqual(['React', 'Node.js']);
    expect(project.deadline.toISOString()).toBe(draft.deadline);
  });

  it('클라이언트가 게시 상태나 작성자 ID를 지정할 수 없다', () => {
    expect(createProjectSchema.safeParse({ ...draft, status: 'OPEN' }).success).toBe(false);
    expect(updateProjectSchema.safeParse({ ownerId: 'intruder' }).success).toBe(false);
    expect(updateProjectSchema.safeParse({ version: 1 }).success).toBe(false);
  });

  it('부분 수정 시 기존 기술 태그를 지우지 않는다', () => {
    const patch = { title: '변경된 공고명', version: 2 };
    expect(updateProjectSchema.parse(patch)).toEqual(patch);
  });

  it.each([
    { amount: -1 },
    { amount: 1.1 },
    { duration: 0 },
    { message: '  ' },
    { freelancerId: 'other' },
  ])('잘못된 지원서 %j를 차단한다', (invalid) => {
    const input = { amount: 10000, duration: 1, message: '지원합니다.', ...invalid };
    expect(applicationSchema.safeParse(input).success).toBe(false);
  });

  it('모집 중 공고를 기본 조회하고 초안 목록·잘못된 필터를 거절한다', () => {
    expect(projectQuerySchema.parse({ page: '2' })).toMatchObject({ page: 2, status: 'OPEN' });
    expect(projectQuerySchema.safeParse({ status: 'DRAFT' }).success).toBe(false);
    expect(projectQuerySchema.safeParse({ minBudget: '500', maxBudget: '100' }).success).toBe(false);
    expect(projectQuerySchema.safeParse({ pageSize: '10000' }).success).toBe(false);
  });
});

describe('프로젝트 상태와 마감 경계', () => {
  const project = { status: 'OPEN', deadline: new Date(draft.deadline) } as const;
  // 마감 1밀리초 전과 마감 시각을 비교해야 지원 가능 구간에 마지막 순간이 포함되는지 알 수 있다.
  const before = new Date(project.deadline.getTime() - 1);

  it('모집 중이며 마감 시각 전일 때만 지원과 선정을 허용한다', () => {
    expect(() => assertOpen(project, before)).not.toThrow();
    expect(() => assertOpen(project, project.deadline)).toThrow();
    expect(() => assertOpen({ ...project, status: 'MATCHED' }, before)).toThrow();
  });

  it('작성자가 다른 경우와 예산 0원 게시를 거부한다', () => {
    expect(() => assertOwner({ ownerId: 'A' }, 'B')).toThrow();
    expect(() => assertPublishable({ ...project, budget: 0 }, before)).toThrow();
  });
});
