/*
 * app/contracts는 내 계약 목록에서 개별 계약과 결제로 이어지는 경로를 담당한다.
 * 진행 중이거나 끝난 거래를 다시 찾을 수 있는 내 계약 화면이다.
 */

import { ContractList } from '@/features/contracts/components/ContractList';

/** 목록의 제목과 사용 안내를 배치하고 회원별 조회와 상세 이동은 ContractList에 맡긴다. */
export default function ContractsPage() {
  return (
    <div className="mx-auto max-w-5xl px-5 py-10">
      <h1 className="mb-2 text-3xl font-bold tracking-tight">내 계약</h1>
      <p className="mb-8 text-slate-600">
        계약서 확인을 누르면 계약 내용과 서명 기록을 볼 수 있습니다. 서명이 끝난 계약서는 PDF로 내려받을
        수 있습니다.
      </p>
      <ContractList />
    </div>
  );
}
