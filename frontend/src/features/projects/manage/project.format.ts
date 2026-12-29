/*
 * features/projects/manage 폴더는 공고의 작성과 수정부터 게시, 지원 현황 확인과 모집 마감까지 담당한다.
 * 이 파일은 공고의 날짜와 원화 표시를 통일하고 화면에서 모집 진행 여부를 판단한다.
 */

import { isAfter } from 'date-fns';

import type { Project } from '@/features/projects/project.types';

const shortDate = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  timeZone: 'Asia/Seoul',
});
// sv-SE는 날짜를 YYYY-MM-DD 순서로 표현한다. 어느 날짜에 해당하는지는 별도의 timeZone으로 한국 시각을 적용한다.
const numericDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });

/** 서버 시각을 한국 날짜로 바꾼다. 날짜가 잘못되어도 상세 화면의 나머지 내용은 보여 준다. */
export function formatProjectDate(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '날짜 확인 필요' : shortDate.format(date);
}

/** 한국 시각 기준의 날짜를 날짜 입력란이 받는 YYYY-MM-DD 형태로 반환한다. */
export function formatDeadlineInput(date: Date) {
  return numericDate.format(date);
}

/** 원 단위 숫자에 천 단위 구분 기호와 원 표시를 붙인다. */
export function formatCurrency(won: number) {
  return `${won.toLocaleString('ko-KR')}원`;
}

/** 서버의 모집 판정과 같이 마감 시각 직전까지만 허용한다. 마감일을 읽을 수 없어도 지원을 열지 않는다. */
export function isRecruiting(project: Project, now = Date.now()) {
  return project.status === 'OPEN' && isAfter(new Date(project.deadline), now);
}
