/*
 * app/contracts는 내 계약 목록에서 개별 계약과 결제로 이어지는 경로를 담당한다.
 * 주소의 계약 번호를 읽어 협상과 서명, 작업 진행을 확인하는 상세 화면을 연다.
 */

import { ContractDetails } from '@/features/contracts/components/ContractDetails';

/** 경로 매개변수가 준비되면 ContractDetails에 ID를 넘긴다. 인쇄할 때는 바깥 여백을 제거한다. */
export default async function ContractPage({ params }: { params: Promise<{ id: string }> }) {
  // 예를 들어 /contracts/abc로 들어오면 [id] 자리에 있던 abc가 params.id로 전달된다.
  const { id } = await params;
  return (
    <div className="mx-auto max-w-5xl px-5 py-10 print:p-0">
      <ContractDetails id={id} />
    </div>
  );
}
