/*
 * app/contracts/orders는 한 회원이 진행하는 개인 거래의 상세 화면과 결제 복귀 경로를 맡는다.
 * 개인 거래의 단계를 다시 열 수 있는 상세 페이지다. 검색 엔진의 색인 대상에서 제외한다.
 */

import { notFound } from 'next/navigation';

import { PracticeDetails } from '@/features/practice-trades/PracticeDetails';

export const metadata = { title: '내 계약', robots: { index: false } };

/** 주소의 ID를 검사한 뒤 거래별로 다른 React 키를 주어 이전 거래의 입력 상태가 남지 않게 한다. */
export default async function PracticePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[\w-]{1,128}$/.test(id)) notFound();
  return <PracticeDetails key={id} id={id} />;
}
