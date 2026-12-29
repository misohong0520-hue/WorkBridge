/*
 * features/applications 폴더는 지원서 제출과 공고별 심사, 지원 결과 확인을 담당한다.
 * 이 파일은 지원 폼이 제출 전에 검사할 금액, 기간, 본문의 기준과 오류 문구를 정의한다.
 */

import { z } from 'zod';

import { budgetSchema, durationSchema } from '../projects/manage/project.schema';

/** 공고의 금액·기간 규칙을 재사용하되 제안 금액은 1원부터 허용한다. 본문은 양끝 공백을 뺀 뒤 길이를 잰다. */
export const applicationSchema = z.object({
  amount: budgetSchema.min(1, '1원 이상의 금액을 제안해 주세요.'),
  duration: durationSchema,
  message: z
    .string()
    .trim()
    .min(1, '제안 내용을 작성해 주세요.')
    .max(5000, '5,000자까지 작성할 수 있어요.'),
});
