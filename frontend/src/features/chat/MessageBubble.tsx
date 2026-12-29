'use client';

/*
 * features/chat 폴더는 계약 전 문의와 계약 대화, 첨부 파일, 메시지함을 담당한다.
 * 이 파일은 대화 한 건의 본문과 첨부, 연결된 계약 제안 및 상대방의 읽음 여부를 표시한다.
 */

import { Button } from '@/components/ui/button';
import { type Contract, formatDate } from '@/features/contracts/contract.types';
import { useContractAction } from '@/features/contracts/hooks/useContracts';
import { getOfferActions, offerAmountNotice } from '@/features/contracts/offer.rules';
import { API_ORIGIN } from '@/lib/api';
import { formatCurrency } from '@/utils/currency';

import type { Message } from './chat.api';

type Props = {
  contract?: Contract;
  message: Message;
  userId: string;
  read: boolean;
  onOffer: () => void;
};

/** 수락 또는 거절한 기록을 먼저 확인하고, 미결정 제안은 현재 검토 대상과 지난 제안으로 구분한다. */
function proposalStatus(offer: Contract['offers'][number], active: boolean) {
  if (offer.acceptedAt) return '수락';
  if (offer.rejectedAt) return '거절';
  return active ? '검토 중' : '지난 제안';
}

/** 메시지와 연결된 제안을 찾아 계약 화면과 같은 기준으로 수락·거절·재제안 버튼을 보여 준다. */
function Proposal({ contract, message, userId, onOffer }: Required<Omit<Props, 'read'>>) {
  // 메시지에는 제안 ID만 연결된다. 금액과 제안 상태는 계약에서 받은 동일한 제안으로 확인한다.
  const offer = contract.offers.find((item) => item.id === message.offerId);
  const accept = useContractAction('제안을 수락했어요. 계약서를 확인해 주세요.');
  const reject = useContractAction('제안을 거절했어요.');
  if (!offer) return <a href="#offers">계약 조건 확인</a>;
  const { pending, needsNewAmount, canAccept, canRespond } = getOfferActions(contract, offer, userId);
  const status = proposalStatus(offer, pending);
  return (
    <div className="mt-2 space-y-2 rounded-lg border border-blue-100 bg-white p-3 text-slate-900">
      <p className="text-xs font-semibold text-blue-700">
        제{offer.version}안 · {status}
      </p>
      <p className="font-bold">
        {formatCurrency(offer.amount)} / {offer.duration}일
      </p>
      <p className="break-words whitespace-pre-wrap">{offer.scope}</p>
      {needsNewAmount && <p className="text-amber-800">{offerAmountNotice}</p>}
      {canRespond && (
        <div className="flex flex-wrap gap-1">
          {canAccept && (
            <Button
              size="sm"
              disabled={accept.isPending || reject.isPending}
              onClick={() => accept.mutate({ path: '/offers/' + offer.id + '/accept' })}
            >
              이 조건 수락
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            disabled={accept.isPending || reject.isPending}
            onClick={() => reject.mutate({ path: '/offers/' + offer.id + '/reject' })}
          >
            거절
          </Button>
          <Button size="sm" variant="outline" onClick={onOffer}>
            다른 조건 제안
          </Button>
        </div>
      )}
    </div>
  );
}

/** 발신자에 따라 말풍선 위치를 정하고 내 메시지에만 읽음 상태를 표시한다. 첨부는 원본 링크와 이미지 미리보기로 나눈다. */
export function MessageBubble({ contract, message, userId, read, onOffer }: Props) {
  const mine = message.senderId === userId;
  const file = message.attachment;
  // 계약 전 문의의 첨부에는 계약 번호가 없다. 파일을 열 때도 해당 대화의 당사자를 확인하는 주소를 쓴다.
  const folder = contract ? '/attachments/' : '/inquiry-attachments/';
  const path = file ? API_ORIGIN + '/api/v1' + folder + encodeURIComponent(file.id) + '/file' : '';
  return (
    <li className={mine ? 'flex flex-col items-end' : 'flex flex-col items-start'}>
      <div
        className={
          'max-w-[94%] space-y-2 rounded-2xl px-4 py-3 ' +
          (mine ? 'rounded-br-sm bg-blue-100 text-slate-900' : 'rounded-bl-sm bg-white')
        }
      >
        <p className="text-xs font-semibold text-slate-600">{mine ? '나' : '상대방'}</p>
        {message.text && <p className="break-words whitespace-pre-wrap">{message.text}</p>}
        {contract && message.offerId && <Proposal {...{ contract, message, userId, onOffer }} />}
        {file && (
          <a
            className="block font-medium text-blue-700 underline"
            target="_blank"
            rel="noreferrer"
            href={path}
          >
            {file.contentType.startsWith('image/') && (
              // 비공개 이미지는 대화 참여 권한을 확인하는 API 주소로 요청한다. 브라우저가 세션 쿠키를 보낼 수 있게 직접 불러온다.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={path + '?preview=1'}
                className="mb-2 max-h-40 max-w-full rounded-lg"
                alt="채팅 첨부 미리보기"
                loading="lazy"
              />
            )}
            {file.contentType === 'application/pdf' ? 'PDF' : '이미지'} 내려받기 ·{' '}
            {Math.ceil(file.size / 1024)}KB
          </a>
        )}
      </div>
      <p className="mt-1 text-xs text-slate-600">
        {formatDate(message.createdAt)} {mine && (read ? '· 읽음' : '· 안 읽음')}
      </p>
    </li>
  );
}
