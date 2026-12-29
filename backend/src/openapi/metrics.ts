/*
 * openapi는 API 입력과 응답을 문서화한다. 화면에서 쓰는 API 타입도 이 규격에서 만든다.
 * 관리자 대시보드가 기간별 지표를 조회하는 규격을 제공한다.
 */

import { metricsQuery, metricsResult } from '../modules/metrics/metrics.schema.js';
import { endpoint } from './registry.js';

/** 통계 조회의 검색 조건과 집계 결과를 관리자 전용 경로에 연결한다. */
export function registerMetrics() {
  endpoint({
    method: 'get',
    tag: '운영 통계',
    path: '/admin/metrics',
    summary:
      '통계 담당자만 조회. 한국 시간 양 끝 날짜 포함, 기본값은 이번 달 시드 제외. 거래 상태는 계약 및 금액에만 적용',
    query: metricsQuery,
    result: metricsResult,
  });
}
