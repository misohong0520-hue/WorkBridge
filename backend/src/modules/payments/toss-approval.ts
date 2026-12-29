/*
 * modules/payments 폴더는 계약 대금의 주문·승인과 환불을 처리하고 지출·수익·정산 내역을 제공한다.
 * 이 파일은 토스 승인과 주문 조회를 한곳에서 처리하고, 승인 거절·응답 유실·조회 실패를 구분해 결제 상태를 돌려준다.
 */

import type { PaymentStatus } from '../../generated/prisma/client.js';
import { confirmToss, lookupToss, TossApprovalRejected } from '../../integrations/toss/toss.client.js';
import type { PaymentRequest } from '../../integrations/toss/toss.types.js';
import { resolveStatus } from './payment.rules.js';

/**
 * 최초 승인에 실패하면 주문 조회로 결과를 확인한다. 조회 모드에서는 저장된 주문 번호로 바로 조회한다.
 * 일반 계약과 1인 거래에서 결제사 응답을 같은 기준으로 판정한다.
 * 'confirm'은 각 거래가 최초 승인 권한을 확보했을 때만 사용한다.
 */
export async function resolveTossApproval(
  input: PaymentRequest,
  mode: 'confirm' | 'lookup',
): Promise<PaymentStatus> {
  let declined = false;
  if (mode === 'confirm') {
    try {
      return resolveStatus(input, await confirmToss(input));
    } catch (error) {
      // 응답을 받지 못해도 결제는 끝났을 수 있다. 승인 요청을 반복하지 않고 주문을 조회한다.
      declined = error instanceof TossApprovalRejected;
    }
  }

  // null은 결제사가 내역이 없다고 응답한 경우다. 조회 자체가 실패하면 결과를 보류한다.
  const result = await lookupToss(input.orderId).catch(() => undefined);
  if (declined && result === null) return 'FAILED';
  return resolveStatus(input, result ?? null);
}
