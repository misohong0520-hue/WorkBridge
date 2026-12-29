/*
 * app/messages/[id] 폴더는 주소에서 문의 번호가 바뀌는 개별 문의 화면을 담당한다.
 * 이 파일은 /messages/ 뒤에 있는 번호를 꺼내 해당 문의 내용을 불러올 화면에 넘긴다.
 */

import { InquiryChat } from '@/features/chat/ContractChat';

export const metadata = { title: '문의 대화' };

/** 주소에서 문의 번호를 받는다. 실제 메시지는 서버에서 참여자가 맞는지 확인한 뒤에만 보여 준다. */
export default async function InquiryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <InquiryChat id={id} />;
}
