/*
 * modules/practice-trades 폴더는 예시 공고나 프리랜서를 선택해 혼자 진행하는 거래를 회원별로 관리한다.
 * 이 파일은 개인 거래용 토스 테스트 주문을 만들고 승인과 재조회를 구분한다. 결과는 요청한 회원의 같은 주문에만 반영한다.
 */

import { randomUUID } from 'node:crypto';

import type { PracticeTrade } from '../../generated/prisma/client.js';
import { getProvider } from '../../integrations/toss/toss.client.js';
import type { PaymentRequest } from '../../integrations/toss/toss.types.js';
import { AppError } from '../../middleware/error.middleware.js';
import { isExpired } from '../payments/payment.rules.js';
import { resolveTossApproval } from '../payments/toss-approval.js';
import { checkStage, locked, paid, present } from './practice.service.js';

/** 서버가 토스 결제를 사용하도록 설정된 경우에만 테스트 카드 주문과 승인을 허용한다. */
function requireTestCard() {
  if (getProvider() !== 'TOSS') throw new AppError(503, '지금은 토스 카드 결제를 사용할 수 없습니다.');
}

/** 주문 시각이 없거나 일반 결제와 같은 30분의 대기 시간이 끝났으면 만료로 판단한다. */
function expired(trade: PracticeTrade) {
  return !trade.orderAt || isExpired({ createdAt: trade.orderAt, status: 'READY' });
}

/** 본인 거래의 서명 단계와 버전을 검사한다. 기존 주문이 유효하면 재사용하고, 새 주문이 필요하면 주문 번호와 생성 시각을 저장한다. */
export function order(userId: string, id: string, version: number) {
  requireTestCard();
  return locked(userId, id, async (tx, trade) => {
    checkStage(trade, 'SIGNED', version);
    if (trade.orderId && !expired(trade)) return { orderId: trade.orderId, amount: trade.amount };
    const orderId = 'practice_' + randomUUID();
    await tx.practiceTrade.update({ where: { id, userId }, data: { orderId, orderAt: new Date() } });
    return { orderId, amount: trade.amount };
  });
}

/** 주문 번호·금액·결제 키를 대조하고, 첫 승인은 승인 요청을, 재확인은 조회만 하도록 구분한다. */
async function reserve(userId: string, id: string, input?: PaymentRequest) {
  return locked(userId, id, async (tx, trade) => {
    if (
      input &&
      (trade.orderId !== input.orderId ||
        trade.amount !== input.amount ||
        (trade.paymentKey && input.paymentKey !== trade.paymentKey))
    )
      throw new AppError(400, '내 주문과 결제 요청이 일치하지 않습니다.');
    // 결제창 복귀가 겹쳐도 먼저 보낸 승인이 끝나기 전에 토스를 다시 호출하지 않는다.
    // 본문이 없는 재확인 요청만 처리 중인 주문을 조회한다.
    if (trade.paymentPending && !input) return { trade, mode: 'lookup' as const };
    if (trade.paymentPending || trade.provider === 'TOSS') return { trade, mode: null };
    if (!input) throw new AppError(409, '확인할 결제가 없습니다.');
    checkStage(trade, 'SIGNED', trade.version);
    if (expired(trade)) throw new AppError(409, '주문이 만료됐습니다. 결제창을 다시 열어 주세요.');
    const updated = await tx.practiceTrade.update({
      where: { id, userId },
      data: { paymentPending: true, paymentKey: input.paymentKey },
    });
    return { trade: updated, mode: 'confirm' as const };
  });
}

/** 승인 또는 재조회 결과를 같은 주문에만 반영한다. 결제가 확정되면 다음 단계로 넘기고 거절되면 새 주문을 받을 수 있게 한다. */
export async function confirm(userId: string, id: string, input?: PaymentRequest) {
  requireTestCard();
  const { trade, mode } = await reserve(userId, id, input);
  if (!mode) return present(trade);
  const { orderId, paymentKey, amount } = trade;
  if (!orderId || !paymentKey) throw new AppError(409, '승인 정보를 확인해 주세요.');
  // 외부 응답을 기다리는 동안 DB 잠금을 유지하지 않는다. 결과 불명은 재승인 대신 조회만 허용한다.
  const status = await resolveTossApproval({ orderId, paymentKey, amount }, mode);
  const result = await locked(userId, id, async (tx, current) => {
    // 다른 탭에서 거절 확인 후 다시 결제했다면 새 주문의 성공을 옛 주문의 승인으로 알리지 않는다.
    if (current.orderId !== orderId || current.paymentKey !== paymentKey)
      throw new AppError(409, '주문이 변경되었습니다. 현재 거래를 확인해 주세요.', 'STAGE_CHANGED');
    // 같은 주문을 먼저 처리한 결과는 보존한다. 승인 또는 실패가 확실할 때만 대기를 해제한다.
    if (!current.paymentPending || (status !== 'HELD' && status !== 'FAILED')) return current;
    // 여기 도달한 주문은 보관 또는 실패로 판정됐다. 보관 시 다음 단계로 넘기고 실패 시 이전 주문 정보를 지워 다시 시도할 수 있게 한다.
    const change =
      status === 'HELD'
        ? paid(current.kind, 'TOSS')
        : { orderId: null, paymentKey: null, orderAt: null };
    return tx.practiceTrade.update({
      where: { id, userId },
      data: { ...change, paymentPending: false, version: { increment: 1 } },
    });
  });
  // 결제 실패를 알리기 전에 기존 주문 해제를 저장해야 회원이 다음 버전으로 다시 시도할 수 있다.
  if (!result.provider && !result.paymentPending)
    throw new AppError(409, '카드 결제가 완료되지 않았습니다. 다시 시도해 주세요.', 'PAYMENT_DECLINED');
  return present(result);
}
