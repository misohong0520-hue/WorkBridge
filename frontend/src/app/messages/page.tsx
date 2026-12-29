/*
 * app/messages 폴더는 메시지함과 개별 문의의 주소를 담당한다.
 * 이 파일은 /messages를 열었을 때 문의와 계약 대화가 함께 있는 메시지함을 보여 준다.
 */

import { Inbox } from '@/features/chat/Inbox';

export const metadata = { title: '메시지함' };

/** 회원 확인과 대화 목록 조회는 브라우저에서 현재 로그인 상태를 확인할 수 있는 Inbox에 맡긴다. */
export default function MessagesPage() {
  return <Inbox />;
}
