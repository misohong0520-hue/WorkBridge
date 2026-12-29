/*
 * features/applications 폴더는 지원서 제출과 공고별 심사, 지원 결과 확인을 담당한다.
 * 이 파일은 제안문 공백 처리와 금액·기간·본문의 입력 한계를 검사한다.
 */

import { describe, expect, it } from 'vitest';

import { applicationSchema } from './application.schema';

// 정상 지원서를 기준으로 한 필드씩 바꿔 어떤 제약에서 실패했는지 구별한다.
describe('프로젝트 지원서', () => {
  const proposal = { amount: 1_000_000, duration: 30, message: ' 이전 작업물과 개발 계획입니다. ' };

  it('제안서 앞뒤 공백을 제거하고 숫자는 보존한다', () => {
    expect(applicationSchema.parse(proposal)).toEqual({
      ...proposal,
      message: '이전 작업물과 개발 계획입니다.',
    });
  });

  it.each([
    { amount: 0 },
    { amount: 1.5 },
    { duration: -1 },
    { message: '  ' },
    { message: '가'.repeat(5001) },
  ])('금액·기간·제안문 제약을 검사한다 %#', (invalid) => {
    expect(applicationSchema.safeParse({ ...proposal, ...invalid }).success).toBe(false);
  });
});
