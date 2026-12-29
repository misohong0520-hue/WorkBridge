/*
 * modules/applications 폴더는 공고별 지원서 접수와 의뢰인의 선정·거절을 담당한다.
 * 이 파일은 지원 금액과 기간, 자기소개, 거절 사유를 검증하고 서비스가 받을 입력 타입을 정의한다.
 */

import { z } from 'zod';

import { duration, MAX_BUDGET } from '../projects/project.schema.js';

// strictObject는 아래 세 항목 외에 요청자가 임의로 넣은 값도 거부한다. 지원서 상태는 서버에서 정한다.
export const applicationSchema = z.strictObject({
  amount: z.int().min(1).max(MAX_BUDGET),
  duration,
  message: z.string().trim().min(1).max(5000),
});

// 사유를 쓰지 않은 요청도 허용한다. 기본 안내 문구는 거절 처리 시 서비스에서 정한다.
export const rejectionSchema = z
  .strictObject({
    reason: z.string().trim().max(500).optional(),
  })
  .default({});

export type ApplicationInput = z.output<typeof applicationSchema>;
