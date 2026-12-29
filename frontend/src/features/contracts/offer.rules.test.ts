/*
 * features/contracts는 양측이 계약 조건을 합의하고 서명하는 절차를 담당한다.
 * 이 파일은 계약과 채팅 양쪽에서 어떤 제안을 수락하거나 거절할 수 있는지 확인한다.
 */
import { describe, expect, it } from 'vitest';

import { getOfferActions } from './offer.rules';

const contract = { status: 'NEGOTIATING', version: 2 } as const;
const offer = { version: 2, amount: 100, authorId: 'sender', acceptedAt: null, rejectedAt: null };

describe('계약 제안 응답', () => {
  // 결제 금액의 양쪽 경계를 검사한다. 범위 밖의 예전 제안은 거절하거나 다른 금액을 제안할 수 있다.
  it.each([
    [99, false],
    [100, true],
    [1_000_000_000, true],
    [1_000_000_001, false],
  ] as const)('상대방이 보낸 %i원 제안의 수락 가능 여부는 %s이다', (amount, canAccept) => {
    expect(getOfferActions(contract, { ...offer, amount }, 'receiver')).toMatchObject({
      canRespond: true,
      canAccept,
      needsNewAmount: !canAccept,
    });
  });

  it('작성자 본인은 응답할 수 없고 제안이 없을 때도 버튼을 열지 않는다', () => {
    expect(getOfferActions(contract, offer, 'sender')).toMatchObject({
      isOwn: true,
      canRespond: false,
      canAccept: false,
    });
    expect(getOfferActions(contract, undefined, 'receiver').canRespond).toBe(false);
  });

  it('과거 제안, 응답이 끝난 제안과 서명 중인 계약에는 다시 응답할 수 없다', () => {
    const decidedAt = '2026-12-29T12:00:00Z';
    for (const old of [{ version: 1 }, { acceptedAt: decidedAt }, { rejectedAt: decidedAt }]) {
      expect(getOfferActions(contract, { ...offer, ...old }, 'receiver')).toMatchObject({
        canRespond: false,
        canAccept: false,
      });
    }
    expect(getOfferActions({ ...contract, status: 'SIGNING' }, offer, 'receiver').canRespond).toBe(
      false,
    );
  });
});
