/*
 * openapi는 API 입력과 응답을 문서화한다. 화면에서 쓰는 API 타입도 이 규격에서 만든다.
 * 관리자 대시보드의 기간별 지표와 선택 사항인 직전 기간 비교 규격을 제공한다.
 */

import { metricsQuery, metricsResult } from '../modules/admin-metrics/metrics.schema.js';
import { endpoint } from './registry.js';

/** 통계 조회의 검색 조건과 집계 결과를 관리자 전용 경로에 연결한다. */
export function registerMetrics() {
  endpoint({
    method: 'get',
    tag: '운영 통계',
    path: '/admin/metrics',
    summary: '통계 담당자의 기간별 회원·공고·계약·결제 집계와 직전 기간 비교',
    description:
      'METRICS 권한이 필요합니다. from과 to는 함께 지정하며 양 끝 날짜를 포함합니다. 날짜를 생략하면 한국 시간 이달 1일부터 오늘까지, scope를 생략하면 회원 활동(TEST)을 집계합니다. 현재 거래 상태는 계약과 금액에만 적용합니다. compare=previous를 지정하면 같은 일수의 직전 기간도 동일한 조건으로 previous에 제공합니다. 비교 기간이 서기 1년보다 앞서면 400을 반환합니다.',
    query: metricsQuery,
    result: metricsResult,
  });
}
