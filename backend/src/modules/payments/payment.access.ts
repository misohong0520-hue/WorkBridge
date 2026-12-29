/*
 * modules/payments는 결제 주문과 환불, 정산 이력을 관리한다.
 * 이 파일은 관리 요청이 실제로 실행될 때 권한을 확인하고, 같은 기준으로 처리 가능한 환불을 가려낸다.
 */

import type { Contract, Payment, Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../middleware/error.middleware.js';

/** 해당 트랜잭션의 회원이 현재 요청한 업무를 맡을 수 있는지 확인한다. 한 권한으로 다른 업무를 처리할 수 없다. */
export async function requirePaymentAccess(
  tx: Prisma.TransactionClient,
  action: 'LIST' | 'SETTLEMENTS' | 'REFUNDS',
) {
  const [access] = await tx.$queryRaw<{ refunds: boolean; settlements: boolean }[]>`
    SELECT public.wb_has_permission('REFUNDS') AS refunds,
           public.wb_has_permission('SETTLEMENTS') AS settlements
    WHERE NOT EXISTS (SELECT FROM public.member_restrictions WHERE user_id = public.wb_actor())
  `;
  const allowed =
    access &&
    ((action !== 'SETTLEMENTS' && access.refunds) || (action !== 'REFUNDS' && access.settlements));
  if (!allowed) throw new AppError(403, '이 작업을 처리할 관리 권한이 없습니다.', 'FORBIDDEN');
  return access;
}

/** 의뢰인의 내역과 실제 접수에서 정산 전 계약에 보관된 전액을 같은 결제 방식으로 돌려줄 수 있는지 검사한다. */
export function canRequestRefund(
  payment: Pick<Payment, 'status' | 'checkReason' | 'amount' | 'provider'>,
  contract: Pick<Contract, 'status' | 'amount'>,
  provider: Payment['provider'] | null,
) {
  return (
    payment.provider === provider &&
    payment.status === 'HELD' &&
    !payment.checkReason &&
    contract.amount === payment.amount &&
    ['ACTIVE', 'DELIVERED', 'REVISION_REQUESTED'].includes(contract.status)
  );
}

/** 관리자 목록과 실제 처리에서 본인 결제, 대조가 필요한 주문, 아직 응답을 기다리는 취소를 제외한다. */
export function canProcessRefund(
  payment: Pick<Payment, 'status' | 'checkReason' | 'retryAt' | 'provider'>,
  isOwner: boolean,
  provider: Payment['provider'] | null,
) {
  if (isOwner || payment.status !== 'REFUND_PENDING' || payment.provider !== provider) return false;
  // 요청 도중 서버가 종료된 경우에는 대기 시각이 지난 뒤 같은 환불 번호로 결과부터 확인한다.
  if (payment.checkReason === 'CANCEL_IN_PROGRESS')
    return !!payment.retryAt && payment.retryAt <= new Date();
  return !payment.checkReason || payment.checkReason === 'CANCEL_UNKNOWN';
}
