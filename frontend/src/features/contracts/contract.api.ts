/*
 * features/contracts 폴더는 조건 협상부터 서명, 납품과 검수까지 계약 진행에 필요한 기능을 모은다.
 * 이 파일은 계약 조회와 제안·서명 등 계약 상태를 바꾸는 요청을 공통 API로 보낸다.
 */

import { api } from '@/lib/api';

import type { Contract, ContractSummary } from './contract.types';

/** 로그인한 회원이 참여한 계약의 요약 목록을 요청한다. */
export function getContracts() {
  return api<ContractSummary[]>('/contracts');
}

/** 계약 ID를 경로 한 구간으로 인코딩해 제안, 서명, 납품 기록을 포함한 상세 정보를 가져온다. */
export function getContract(id: string) {
  return api<Contract>('/contracts/' + encodeURIComponent(id));
}

/** 화면에서 정한 작업 경로로 POST 요청을 보낸다. 전달할 값이 있으면 JSON 본문에 담는다. */
export function submitAction(action: { path: string; body?: unknown }) {
  return api(action.path, { method: 'POST', body: JSON.stringify(action.body) });
}
