/*
 * features/contracts 폴더는 조건 협상부터 서명, 납품과 검수까지 계약 진행에 필요한 기능을 모은다.
 * 이 파일은 계약 조회와 제안·서명 요청을 보내고, 계약서 파일은 JSON 응답과 구분해 읽는다.
 */

import { api, API_ORIGIN, ApiError } from '@/lib/api';

import type { Contract, ContractSummary } from './contract.types';

export type ContractSource = 'contracts' | 'practice';

/** 회원 계약과 개인 거래의 주소를 구분한다. 서버가 발급한 PDF만 반환하고 권한이나 서명 오류는 화면에 전달한다. */
export async function getContractPdf(source: ContractSource, id: string, signal: AbortSignal) {
  const path = '/api/v1/' + source + '/' + encodeURIComponent(id) + '/pdf';
  const response = await fetch(API_ORIGIN + path, {
    credentials: 'include',
    cache: 'no-store',
    signal,
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new ApiError(
      error?.message ?? '계약서를 내려받지 못했습니다. 잠시 후 다시 시도해 주세요.',
      response.status,
      error?.code ?? 'PDF_DOWNLOAD',
    );
  }
  // 로그인 페이지나 전송 도중 끊긴 파일이 저장되지 않도록 PDFKit이 넣은 시작과 끝 표시를 확인한다.
  const file = await response.blob();
  if (
    file.type.split(';')[0] !== 'application/pdf' ||
    (await file.slice(0, 5).text()) !== '%PDF-' ||
    !(await file.slice(-1024).text()).trimEnd().endsWith('%%EOF')
  )
    throw new Error('Invalid contract PDF');
  return file;
}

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
