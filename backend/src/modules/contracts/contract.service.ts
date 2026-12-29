/*
 * modules/contracts 폴더는 계약 조건 협상과 서명부터 작업 진행, 납품과 정산까지 담당한다.
 * 이 파일은 내가 참여한 계약의 목록과 상세 이력을 화면에서 사용할 형태로 조회한다.
 */

import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { settlementNetAmount } from './settlement.js';

const participant = { select: { id: true, name: true } };
const summary = {
  project: { select: { title: true } },
  client: participant,
  freelancer: participant,
};

/** 양쪽 역할로 참여한 계약을 함께 찾아 프로젝트 제목과 당사자, 금액, 상태를 최근 변경순으로 반환한다. */
export function getContracts(userId: string) {
  return withActor(userId, (tx) =>
    tx.contract.findMany({
      where: { OR: [{ clientId: userId }, { freelancerId: userId }] },
      select: { id: true, status: true, amount: true, updatedAt: true, ...summary },
      orderBy: { updatedAt: 'desc' },
    }),
  );
}

/**
 * 당사자가 계약 하나를 열 때 제안과 납품 이력, 최신 결제 한 건, 정산과 후기를 함께 가져온다.
 * 계약이 보이지 않으면 404를 반환하고, 이전 정산 내역도 표시할 수 있도록 순지급액을 보완한다.
 */
export async function getContract(userId: string, id: string) {
  const contract = await withActor(userId, (tx) =>
    tx.contract.findFirst({
      // 주소로 받은 계약 번호가 맞아도 내 거래가 아니면 조회되지 않는다. 두 역할 중 어느 쪽으로 참여했는지 함께 확인한다.
      where: { id, OR: [{ clientId: userId }, { freelancerId: userId }] },
      include: {
        ...summary,
        project: { select: { title: true, description: true } },
        application: { select: { amount: true, duration: true, message: true } },
        offers: { orderBy: { version: 'desc' } },
        signatures: { select: { signerId: true, name: true, signedAt: true, version: true } },
        progress: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] },
        deliveries: { orderBy: { version: 'desc' }, include: { revision: true } },
        // 한 계약에 실패한 주문과 다시 시도한 주문이 함께 남을 수 있다. 상세 화면에는 가장 최근 주문의 상태만 표시한다.
        payments: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { orderId: true, amount: true, status: true, provider: true, checkReason: true },
        },
        settlement: {
          select: { amount: true, feeRate: true, feeAmount: true, netAmount: true, createdAt: true },
        },
        reviews: { orderBy: { createdAt: 'asc' } },
      },
    }),
  );
  if (!contract) throw new AppError(404, '계약을 찾을 수 없습니다.');
  // 재협상 전 서명은 이력으로만 남긴다. 화면에는 현재 조건에 동의한 서명만 보여 준다.
  const signatures = contract.signatures.filter((s) => s.version === contract.version);
  // 대금이 보관 중이어도 결제사 확인이 필요하면 납품과 검수를 멈춘다. 화면에는 내부 사유 대신 확인 여부만 보낸다.
  const payments = contract.payments.map(({ checkReason, ...payment }) => ({
    ...payment,
    needsCheck: Boolean(checkReason),
  }));
  const stored = contract.settlement;
  const settlement = stored && { ...stored, netAmount: settlementNetAmount(stored) };
  return { ...contract, signatures, payments, settlement };
}
