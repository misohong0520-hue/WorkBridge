'use client';

/*
 * features/chat 폴더는 계약 전 문의와 계약 대화, 첨부 파일, 메시지함을 담당한다.
 * 이 파일은 두 대화에서 같은 메시지 목록과 입력창을 쓰고 계약 대화에만 조건 제안 기능을 붙인다.
 */

import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { AccessGate } from '@/components/common/AccessGate';
import { Button } from '@/components/ui/button';
import { OfferForm } from '@/features/contracts/components/Offers';
import type { Contract } from '@/features/contracts/contract.types';
import { ProfileInitial } from '@/features/profile/components/ProfileInitial';

import type { InquiryPage } from './chat.api';
import { MessageBubble } from './MessageBubble';
import { MessageForm } from './MessageForm';
import { refreshChat, useChat } from './useChat';

/** 계약 상세에 표시할 대화를 연다. 메시지함에서 계약 링크로 들어온 경우 대화 영역이 렌더링된 뒤 이동한다. */
export function ContractChat({ contract, userId }: { contract: Contract; userId: string }) {
  useEffect(() => {
    if (window.location.hash === '#chat') document.getElementById('chat')?.scrollIntoView();
  }, [contract.id]);
  return <Conversation id={contract.id} userId={userId} contract={contract} />;
}

/** 주소로 직접 문의를 열어도 로그인한 회원이 누구인지 확인한 다음 그 회원의 권한으로만 요청한다. */
export function InquiryChat({ id }: { id: string }) {
  return (
    <main className="mx-auto max-w-3xl px-5 py-8">
      <Link
        href="/messages"
        className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-blue-700"
      >
        <ArrowLeft size={16} aria-hidden /> 메시지함
      </Link>
      <AccessGate>{(me) => <Conversation key={id + me.id} id={id} userId={me.id} />}</AccessGate>
    </main>
  );
}

/** 상대 이름과 문의한 공고를 표시한다. 프로필에서 직접 시작한 문의에는 연결된 공고가 없다. */
function InquiryTitle({ counterpart, project }: InquiryPage) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <ProfileInitial {...counterpart} />
      <div className="min-w-0">
        <h1 className="text-lg font-bold wrap-anywhere">{counterpart.name}</h1>
        {project ? (
          <Link
            href={'/projects/' + project.id}
            className="text-primary font-medium wrap-anywhere hover:underline"
          >
            {project.title}
          </Link>
        ) : (
          <span className="text-slate-600">프로필 문의</span>
        )}
      </div>
    </div>
  );
}

type Props = { id: string; userId: string; contract?: Contract };

/** 조회한 대화를 보여 준다. 읽기 전용인 대화에서는 내역만 보여 주고 새 제안과 전송은 숨긴다. */
function Conversation({ id, userId, contract }: Props) {
  const kind = contract ? 'chat' : 'inquiry';
  const cache = useQueryClient();
  const [editing, setEditing] = useState<number>();
  const list = useRef<HTMLUListElement>(null);
  const sticky = useRef(true);
  const { path, query, latest, items, last, marker } = useChat(kind, id, userId);
  // 이전 메시지를 읽는 사람의 위치를 지키기 위해 목록 끝을 보고 있던 경우에만 새 메시지를 따라간다.
  useEffect(() => {
    if (sticky.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [last]);
  const canOffer = contract && ['NEGOTIATING', 'SIGNING'].includes(contract.status);
  /** 현재 계약 버전의 제안 입력창을 열거나 닫는다. 버전이 바뀌면 이전 조건의 입력창은 더 이상 표시하지 않는다. */
  const toggle = () => setEditing(editing === contract?.version ? undefined : contract?.version);
  return (
    <section
      id="chat"
      className="panel space-y-4 p-5 text-sm print:hidden"
      aria-label={contract ? '계약 대화' : '문의 대화'}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {contract && <h2 className="text-lg font-bold">계약 대화</h2>}
        {latest && 'counterpart' in latest && <InquiryTitle {...latest} />}
        {!!latest?.unreadCount && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              sticky.current = true;
              if (list.current) list.current.scrollTop = list.current.scrollHeight;
            }}
          >
            새 메시지 {latest.unreadCount}개
          </Button>
        )}
      </div>
      {query.isPending && <p>대화를 불러오는 중…</p>}
      {query.error && (
        <p role="alert">
          {query.error.message}{' '}
          <Button size="sm" onClick={() => query.refetch()}>
            다시 불러오기
          </Button>
        </p>
      )}
      {latest && (
        <>
          {query.hasNextPage && (
            <Button
              size="sm"
              variant="ghost"
              disabled={query.isFetching}
              onClick={async () => {
                const node = list.current;
                if (!node) return;
                sticky.current = false;
                // 이전 메시지를 위에 추가한 뒤 늘어난 높이만큼 스크롤해 기존 대화의 시작 지점을 맞춘다.
                const distanceFromBottom = node.scrollHeight - node.scrollTop;
                await query.fetchNextPage();
                // 화면에 새 목록을 그릴 다음 시점에 높이를 다시 재야 추가된 메시지가 계산에 포함된다.
                requestAnimationFrame(() => {
                  node.scrollTop = node.scrollHeight - distanceFromBottom;
                });
              }}
            >
              이전 대화 불러오기
            </Button>
          )}
          <ul
            ref={list}
            tabIndex={0}
            aria-label="메시지 내역"
            className="max-h-96 space-y-3 overflow-y-auto rounded-xl bg-slate-50 p-3"
            onScroll={({ currentTarget: t }) => {
              // 전체 높이에서 이미 지나온 길이와 지금 보이는 높이를 빼면 아래에 남은 거리다. 40픽셀 미만이면 끝으로 간주한다.
              sticky.current = t.scrollHeight - t.scrollTop - t.clientHeight < 40;
            }}
          >
            {!items.length && (
              <li className="p-3 text-slate-600">
                두 분만 볼 수 있는 대화입니다. 먼저 인사를 건네 보세요.
              </li>
            )}
            {items.map((message) => (
              <MessageBubble
                key={message.id}
                message={message}
                contract={contract}
                mine={message.senderId === userId}
                read={message.sequence <= latest.otherReadThrough}
                onOffer={() => setEditing(contract?.version)}
              />
            ))}
            <li ref={marker} aria-hidden className="h-px" />
          </ul>
          {latest.readOnly ? (
            <p>
              {contract
                ? '종료된 거래의 대화 내역입니다.'
                : '모집이 종료되어 이전 대화만 볼 수 있습니다.'}
            </p>
          ) : (
            <>
              {canOffer && (
                <Button variant="outline" size="sm" onClick={toggle}>
                  {editing === contract.version ? '조건 입력 닫기' : '대화에서 조건 제안'}
                </Button>
              )}
              {canOffer && editing === contract.version && <OfferForm contract={contract} />}
              <MessageForm
                path={path}
                onSent={() => {
                  sticky.current = true;
                  refreshChat(cache, userId, kind, id);
                }}
              />
            </>
          )}
        </>
      )}
    </section>
  );
}
