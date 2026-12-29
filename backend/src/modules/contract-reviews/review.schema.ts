/*
 * modules/contract-reviews 폴더는 완료한 계약의 의뢰인과 프리랜서가 상대방에게 남기는 후기를 처리한다.
 * 이 파일은 별점은 1~5점, 글은 공백을 다듬어 2~1,000자로 제한한다. 평가 태그는 중복 없이 최대 다섯 개까지 허용한다.
 */

import { z } from 'zod';
// 태그 이름 앞의 역할은 작성자 기준이다. 예를 들어 의뢰인은 프리랜서의 기술력을, 프리랜서는 의뢰인의 피드백을 평가한다.
const clientTags = ['책임감', '소통', '기술력', '일정 준수', '품질'] as const;
const freelancerTags = [
  '명확한 요구사항',
  '신속한 피드백',
  '원활한 소통',
  '합리적 일정',
  '상호 존중',
] as const;
export const reviewSchema = z.strictObject({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(2).max(1000),
  // Set에는 같은 값이 한 번만 남는다. 공백을 정리한 뒤 Set의 크기가 원래 배열 길이보다 작으면 중복이다.
  tags: z
    .array(z.string().trim().min(1).max(24))
    .max(5)
    .refine((tags) => new Set(tags).size === tags.length, '중복된 평가 태그입니다.')
    .optional(),
});

/** 작성자가 이 계약에서 맡은 역할에 맞는 태그만 골랐는지 검사한다. 태그를 고르지 않은 후기도 허용한다. */
export function validTags(isClient: boolean, tags: string[] = []) {
  const allowed: readonly string[] = isClient ? clientTags : freelancerTags;
  return tags.every((tag) => allowed.includes(tag));
}
export type ReviewInput = z.infer<typeof reviewSchema>;
