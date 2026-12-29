/*
 * modules/admin-metrics는 관리자에게 기간별 통계를 제공한다.
 * 이 파일은 검증한 검색 조건과 세션의 회원 번호를 서비스에 전달하고 집계 결과만 응답한다.
 */

import type { RequestHandler } from 'express';

import { metricsQuery, resolveRange } from './metrics.schema.js';
import { getMetrics } from './metrics.service.js';

/** 날짜를 생략한 요청은 매번 한국 시각의 이번 달로 계산한다. 잘못된 조건은 공통 오류 처리기가 400으로 변환한다. */
export const showMetrics: RequestHandler = async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const query = metricsQuery.parse(req.query);
  res.json(await getMetrics(req.user.id, resolveRange(query), query.compare));
};
