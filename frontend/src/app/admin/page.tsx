/*
 * app/admin은 관리 권한이 필요한 지표, 회원, 신고와 정산 화면의 경로를 모은다.
 * 운영 담당자가 처음 들어오는 관리자 홈이다.
 */

import { MetricsDashboard } from '@/features/admin-metrics/MetricsDashboard';

/** 기간과 데이터 범위 선택, 통계 조회와 표시를 담당하는 MetricsDashboard를 배치한다. */
export default function Page() {
  return <MetricsDashboard />;
}
