/*
 * modules/estimates 폴더는 공고 초안의 기능과 수량을 검토하고 견적을 산출해 예산에 반영한다.
 * 이 파일은 초안 버전을 필수로 받고 사용자가 기능과 수량을 지정한 경우 분석 모듈의 작업 목록 규칙으로 검증한다.
 */

import { z } from 'zod';

import { workItems } from '../../integrations/ai/estimate.scope.js';
import { versionSchema } from '../contracts/contract.schema.js';

export const draftSchema = z.strictObject({ version: versionSchema, work: workItems.optional() });
