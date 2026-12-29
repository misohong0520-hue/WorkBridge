/*
 * features/chat 폴더는 계약 전 문의와 계약 대화, 첨부 파일, 메시지함을 담당한다.
 * 이 파일은 문의와 계약에 맞는 API 주소를 만들고 메시지와 마지막 읽음 위치를 주고받는다.
 */

import type { components } from '@/generated/api';
import { api } from '@/lib/api';

export type Message = components['schemas']['ChatMessage'];
export type InquiryPage = components['schemas']['InquiryPage'];
export type InboxData = components['schemas']['Inbox'];
export type ChatKind = 'chat' | 'inquiry';
export type InquiryTarget = { projectId: string } | { freelancerId: string } | { applicationId: string };
type Page = components['schemas']['ChatPage'] | InquiryPage;
type Draft = { requestId: string; text: string; file?: File };

/** 공고·프로필·지원서 중 누른 대상 하나만 보낸다. 대화 상대와 기존 대화 재사용 여부는 서버가 결정한다. */
export function openInquiry(target: InquiryTarget) {
  return api<{ id: string }>('/inquiries', { method: 'POST', body: JSON.stringify(target) });
}

/** 대화 종류가 다르면 같은 번호여도 별개의 주소로 조회하고 전송한다. */
export function chatPath(kind: ChatKind, id: string) {
  return (kind === 'chat' ? '/contracts/' : '/inquiries/') + encodeURIComponent(id);
}

/** 처음에는 최근 메시지를 가져온다. 이전 대화가 필요하면 서버가 준 경계 순번을 before에 넣어 요청한다. */
export function getMessagePage(path: string, before: number | null, signal: AbortSignal) {
  return api<Page>(path + '/messages' + (before ? '?before=' + before : ''), { signal });
}

/** 글만 있으면 JSON으로, 파일이 있으면 FormData로 보낸다. 두 요청 모두 재전송을 구분할 요청 ID를 함께 보낸다. */
export function sendMessage(path: string, { text, requestId, file }: Draft) {
  if (!file)
    return api<Message>(path + '/messages', {
      method: 'POST',
      body: JSON.stringify({ requestId, text }),
    });
  // FormData는 파일 자체와 짧은 글을 같은 요청에 담을 수 있다. 서버의 첨부 전용 경로에서 둘을 함께 읽는다.
  const body = new FormData();
  body.set('requestId', requestId);
  body.set('file', file);
  if (text) body.set('text', text);
  return api<Message>(path + '/attachments', { method: 'POST', body });
}

/** 확인한 마지막 메시지의 순번을 저장하고 서버가 반영한 읽음 위치를 받는다. */
export function readThrough(path: string, sequence: number) {
  return api<{ readThrough: number }>(path + '/messages/read', {
    method: 'PATCH',
    body: JSON.stringify({ sequence }),
  });
}
