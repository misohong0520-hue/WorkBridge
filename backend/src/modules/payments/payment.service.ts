/*
 * modules/payments 폴더는 계약 대금의 주문·승인과 환불을 처리하고 지출·수익·정산 내역을 제공한다.
 * 이 파일은 승인 요청을 한 번만 보내고, 웹훅이 기록한 대조 결과와 승인 응답을 함께 확인해 거래 진행 여부를 정한다.
 */

import type { Payment, PaymentStatus } from '../../generated/prisma/client.js';
import { getProvider } from '../../integrations/toss/toss.client.js';
import type { PaymentRequest } from '../../integrations/toss/toss.types.js';
import { AppError } from '../../middleware/error.middleware.js';
import { updateContract } from '../contracts/contract.transaction.js';
import { getOrder, publicOrder } from './order.service.js';
import { isExpired, validateOrder, validatePayment } from './payment.rules.js';
import { resolveTossApproval } from './toss-approval.js';

/** 주문 생성 때와 서버의 현재 결제 방식이 다르면 승인을 중단해 모의 주문과 토스 주문이 섞이는 일을 막는다. */
function ensureMode(order: Payment) {
  if (order.provider !== getProvider())
    throw new AppError(409, '결제 방식이 변경되었습니다. 주문 상태를 확인해 주세요.');
}

/** 계약을 잠근 뒤 승인 정보를 다시 검사한다. 유효한 대기 주문만 승인 중으로 바꾸고 이번 요청에서 결제사에 승인을 요청할 수 있는지 알려 준다. */
async function reserveOrder(userId: string, order: Payment, input: PaymentRequest) {
  return updateContract(order.contractId, userId, async (tx, contract) => {
    const current = await tx.payment.findUniqueOrThrow({ where: { id: order.id } });
    validatePayment(input, current, contract.amount);
    // 결제 버튼을 두 번 누른 경우 먼저 처리된 요청이 상태를 바꾼다. 다음 요청은 reserved가 false여서 토스를 다시 호출하지 않는다.
    if (current.status !== 'READY') return { result: { order: current, reserved: false } };
    ensureMode(current);
    validateOrder(contract, userId);
    if (isExpired(current))
      throw new AppError(409, '주문이 만료되었습니다. 결제 화면을 다시 열어 주세요.');
    const reserved = await tx.payment.update({
      where: { id: current.id },
      data: { status: 'CONFIRMING', paymentKey: input.paymentKey },
    });
    return { result: { order: reserved, reserved: true } };
  });
}

/** 승인 중이거나 결과가 불명확한 주문에 확인 결과를 반영한다. 대금 보관이 확정되면 계약과 공고를 진행 상태로 바꾸고 양측에 알린다. */
export async function finalize(userId: string, order: Payment, status: PaymentStatus) {
  return updateContract(order.contractId, userId, async (tx, contract) => {
    const current = await tx.payment.findUniqueOrThrow({ where: { id: order.id } });
    // 웹훅이 먼저 승인을 확정했다면 뒤늦게 도착한 응답으로 상태를 되돌리지 않는다.
    if (!['CONFIRMING', 'UNKNOWN'].includes(current.status)) return { result: publicOrder(current) };
    // 요청 뒤에 웹훅이 잔액 불일치를 확인했다면 이전 응답으로 해제하지 않는다. 새 조회가 일치해야 보관을 확정한다.
    if (
      current.checkReason === 'PG_MISMATCH' &&
      (order.checkReason !== current.checkReason ||
        order.updatedAt.getTime() !== current.updatedAt.getTime() ||
        status === 'UNKNOWN')
    )
      return { result: publicOrder(current) };
    const amount = validateOrder(contract, userId);
    if (amount !== current.amount) throw new AppError(409, '계약 금액이 변경되었습니다.');
    const updated = await tx.payment.update({
      where: { id: current.id },
      data: {
        status,
        heldAt: status === 'HELD' ? new Date() : null,
        checkReason: status === 'UNKNOWN' ? 'APPROVAL_UNKNOWN' : null,
        retryAt: status === 'UNKNOWN' ? new Date(Date.now() + 60_000) : null,
      },
    });
    const result = publicOrder(updated);
    // 결과가 불확실한 UNKNOWN도 이 지점에서 멈춘다. 이후 재조회에서 보관이 확인돼야 작업을 시작할 수 있다.
    if (status !== 'HELD') return { result };
    await tx.contract.update({ where: { id: contract.id }, data: { status: 'ACTIVE' } });
    await tx.project.update({ where: { id: contract.projectId }, data: { status: 'IN_PROGRESS' } });
    return {
      result,
      notice: {
        type: 'PAYMENT_HELD',
        both: true,
        title: '결제 확인 완료',
        message: '결제가 확인되어 작업을 시작할 수 있어요.',
        eventKey: 'payment:' + current.id,
      },
    };
  });
}

/** 결제 키가 남은 미확정 주문만 다시 확인한다. 토스 거래는 기존 승인 결과를 조회하고 모의 거래는 보관으로 처리한다. */
export async function reconcileOrder(userId: string, orderId: string) {
  const order = await getOrder(userId, orderId);
  if (!['UNKNOWN', 'CONFIRMING'].includes(order.status) || !order.paymentKey) return publicOrder(order);
  ensureMode(order);
  const input = { orderId, amount: order.amount, paymentKey: order.paymentKey };
  const status = order.provider === 'MOCK' ? 'HELD' : await resolveTossApproval(input, 'lookup');
  return finalize(userId, order, status);
}

/** 주문을 승인 중으로 전환한 요청만 결제사에 승인을 요청한다. 이미 처리 중이거나 완료된 주문은 현재 상태를 그대로 반환한다. */
export async function confirmPayment(userId: string, input: PaymentRequest) {
  const previous = await getOrder(userId, input.orderId);
  const { order, reserved } = await reserveOrder(userId, previous, input);
  if (!reserved) return publicOrder(order);
  // 이 요청이 READY → CONFIRMING 전환에 성공한 경우에만 승인한다.
  // DB 잠금을 풀고 결제사를 호출하므로 응답이 느려도 다른 작업이 잠금에 묶이지 않는다.
  const status = order.provider === 'MOCK' ? 'HELD' : await resolveTossApproval(input, 'confirm');
  return finalize(userId, order, status);
}
