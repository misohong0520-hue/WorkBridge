/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 한국 시간의 모집 시작과 마감 경계, 마감일·예산 검색 범위와 페이지 크기를 검사한다.
 */

import { describe, expect, it } from 'vitest';

import {
  deadlineFilter,
  effectiveStatus,
  publishStatus,
  recruitmentFilter,
  validateSchedule,
} from '../src/modules/projects/project.schedule.js';
import { projectQuerySchema, startOfKoreanDay } from '../src/modules/projects/project.schema.js';

describe('한국 시간 기준 모집 예약', () => {
  // 문자열 끝의 Z는 UTC 기준이다. 한국은 9시간 빠르므로 아래 두 시각은 한국에서 모두 5월 2일이다.
  const startsAt = new Date('2031-05-01T15:00:00.000Z');
  const deadline = new Date('2031-05-02T14:59:59.999Z');
  const project = { status: 'SCHEDULED', startsAt, deadline } as const;

  it('한국 날짜 자정부터 모집하고, 시작일을 지정하지 않으면 즉시 모집한다', () => {
    expect(startOfKoreanDay('2031-05-02')).toEqual(startsAt);
    expect(startOfKoreanDay('2031-05-01T20:30:00Z')).toEqual(startsAt);
    expect(publishStatus(null, startsAt)).toBe('OPEN');
    const before = new Date(startsAt.getTime() - 1);
    expect(publishStatus(startsAt, before)).toBe('SCHEDULED');
    expect(effectiveStatus(project, before)).toBe('SCHEDULED');
    expect(publishStatus(startsAt, startsAt)).toBe('OPEN');
    expect(effectiveStatus(project, startsAt)).toBe('OPEN');
  });

  it('실제 마감 시각부터 마감으로 조회하고 기존 거래 상태를 유지한다', () => {
    expect(effectiveStatus(project, new Date(deadline.getTime() - 1))).toBe('OPEN');
    expect(effectiveStatus(project, deadline)).toBe('CLOSED');
    expect(effectiveStatus({ ...project, status: 'OPEN' }, deadline)).toBe('CLOSED');
    expect(effectiveStatus({ ...project, status: 'MATCHED' }, deadline)).toBe('MATCHED');
    expect(recruitmentFilter('OPEN', deadline)).toMatchObject({ deadline: { gt: deadline } });
    expect(() => validateSchedule({ ...project, deadline: startsAt })).toThrow('지원 마감');
  });

  it('마감일 상한 날짜를 포함하고 다음날 자정은 제외한다', () => {
    expect(deadlineFilter({ deadlineFrom: '2031-05-02', deadlineTo: '2031-05-02' })).toEqual({
      deadline: { gte: startsAt, lt: new Date('2031-05-02T15:00:00Z') },
    });
    expect(
      projectQuerySchema.safeParse({ deadlineFrom: '2031-05-02', deadlineTo: '2031-05-01' }).success,
    ).toBe(false);
  });

  it('공백으로 비운 예산은 제한하지 않고 직접 입력한 0원은 유지한다', () => {
    const unbounded = projectQuerySchema.parse({ minBudget: ' ', maxBudget: '  ' });
    expect(unbounded.minBudget).toBeUndefined();
    expect(unbounded.maxBudget).toBeUndefined();
    expect(projectQuerySchema.parse({ minBudget: '500', maxBudget: ' ' }).minBudget).toBe(500);
    expect(projectQuerySchema.parse({ maxBudget: '0' }).maxBudget).toBe(0);
  });

  it('기본 페이지당 10건, 최대 10건으로 제한한다', () => {
    expect(projectQuerySchema.parse({})).toMatchObject({ page: 1, pageSize: 10, status: 'OPEN' });
    expect(projectQuerySchema.safeParse({ pageSize: '11' }).success).toBe(false);
  });
});
