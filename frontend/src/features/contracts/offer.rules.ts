/*
 * features/contracts는 조건 협상부터 서명, 납품과 검수까지 계약 진행을 담당한다.
 * 이 파일은 계약 화면과 채팅에서 같은 제안에 같은 응답 버튼을 표시하도록 판단한다.
 */

import { offerSchema } from './contract.schema';
import type { Contract } from './contract.types';

export const offerAmountNotice =
  '카드 결제를 위해 계약 금액을 100원 이상 10억 원 이하로 다시 제안해 주세요.';

type Offer = Pick<
  Contract['offers'][number],
  'version' | 'authorId' | 'amount' | 'acceptedAt' | 'rejectedAt'
>;

/** 현재 계약 버전과 회원 번호로 응답 가능 여부를 구한다. 결제 범위를 벗어난 예전 제안도 거절할 수 있다. */
export function getOfferActions(
  contract: Pick<Contract, 'version' | 'status'>,
  offer: Offer | undefined,
  userId: string,
) {
  const isOwn = offer?.authorId === userId;
  const pending =
    contract.status === 'NEGOTIATING' &&
    offer?.version === contract.version &&
    !offer.acceptedAt &&
    !offer.rejectedAt;
  // 입력 폼과 같은 금액 기준으로 수락만 제한한다. 최종 결정은 서버가 다시 검사한다.
  const needsNewAmount = pending && !offerSchema.shape.amount.safeParse(offer.amount).success;
  const canRespond = pending && !isOwn;
  return { isOwn, pending, needsNewAmount, canRespond, canAccept: canRespond && !needsNewAmount };
}
