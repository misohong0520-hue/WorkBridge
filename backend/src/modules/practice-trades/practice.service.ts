/*
 * modules/practice-trades 폴더는 예시 공고나 프리랜서를 선택해 혼자 진행하는 거래를 회원별로 관리한다.
 * 이 파일은 예시 대상의 정보를 확인해 본인 거래에 복사하고, 서명부터 정산·후기까지 사용자와 예시 상대의 행동을 반영한다.
 */

import type { PracticeTrade, Prisma } from '../../generated/prisma/client.js';
import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { settlementAmounts } from '../contracts/settlement.js';
import { assertOpen } from '../projects/project.lock.js';
import { databaseNow } from '../projects/project.schedule.js';
import {
  marketClientPrefix,
  type PracticeAction,
  practiceResult,
  type StartInput,
} from './practice.schema.js';

type Transaction = Prisma.TransactionClient;

/** 거래 시각을 ISO 문자열로 바꾸고 응답 규격에 있는 필드만 남긴다. 결제 키 등 내부 정보는 제외한다. */
export function present(trade: PracticeTrade) {
  return practiceResult.parse({
    ...trade,
    paidAt: trade.paidAt?.toISOString() ?? null,
    settledAt: trade.settledAt?.toISOString() ?? null,
    createdAt: trade.createdAt.toISOString(),
    updatedAt: trade.updatedAt.toISOString(),
  });
}

/** 본인의 개인 거래를 최근 수정한 순으로 읽고, 수정 시각이 같으면 거래 ID로 정렬한다. */
export function list(userId: string) {
  return withActor(userId, async (tx) =>
    (
      await tx.practiceTrade.findMany({
        where: { userId },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      })
    ).map(present),
  );
}

/** 거래 ID와 회원 ID가 모두 일치하는 기록 한 건을 찾아 화면용 데이터로 변환한다. */
export function detail(userId: string, id: string) {
  return withActor(userId, async (tx) =>
    present(await tx.practiceTrade.findUniqueOrThrow({ where: { id, userId } })),
  );
}

/** 지원이라면 다른 의뢰인의 모집 중인 예시 공고를, 직접 의뢰라면 본인 외 프리랜서를 확인하고 제목과 상대 이름을 반환한다. */
async function target(tx: Transaction, userId: string, input: StartInput) {
  if (input.kind === 'APPLY') {
    const post = await tx.project.findFirst({
      where: {
        id: input.targetId,
        deletedAt: null,
        status: { not: 'DRAFT' },
        ownerId: { startsWith: marketClientPrefix },
      },
      select: {
        status: true,
        startsAt: true,
        deadline: true,
        ownerId: true,
        title: true,
        owner: { select: { name: true } },
      },
    });
    if (!post || post.ownerId === userId) throw new AppError(404, '다른 의뢰인의 공고를 선택해 주세요.');
    assertOpen(post, await databaseNow(tx));
    return { title: post.title, counterpart: post.owner.name };
  }
  const freelancer = await tx.user.findFirst({
    where: { id: input.targetId, profile: { role: 'FREELANCER' } },
    select: { name: true },
  });
  if (!freelancer || input.targetId === userId)
    throw new AppError(404, '다른 프리랜서를 선택해 주세요.');
  return { title: input.title, counterpart: freelancer.name };
}

/** 같은 대상과 같은 방식으로 진행 중인 거래가 있으면 이어서 연다. 후기를 마쳤거나 처음 시작할 때만 새 기록을 만든다. */
export function start(userId: string, input: StartInput) {
  return withActor(userId, async (tx) => {
    const { kind, targetId, amount, duration, scope } = input;
    // 한 회원이 같은 대상을 두 번 눌러도 같은 실습을 연다. 공개 거래에는 잠금을 걸지 않는다.
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(20261228,hashtext(${userId}))`;
    const existing = await tx.practiceTrade.findFirst({
      where: { userId, kind, targetId, status: { not: 'REVIEWED' } },
    });
    if (existing) return present(existing);
    // 시작할 때 확인한 제목과 상대 이름을 개인 거래에 복사한다. 이후 단계를 진행해도 원본 공고나 상대 프로필에는 쓰지 않는다.
    const snapshot = await target(tx, userId, input);
    const row = await tx.practiceTrade.create({
      data: { userId, kind, targetId, amount, duration, scope, ...snapshot },
    });
    return present(row);
  });
}

/** 본인 소유의 거래 행을 잠근 다음 최신 값을 읽어 전달한다. 조회와 후속 변경이 같은 트랜잭션에서 이루어진다. */
export function locked<T>(
  userId: string,
  id: string,
  fn: (tx: Transaction, trade: PracticeTrade) => Promise<T>,
) {
  return withActor(userId, async (tx) => {
    await tx.$queryRaw`SELECT id FROM practice_trades WHERE id=${id} AND user_id=${userId} FOR UPDATE`;
    const trade = await tx.practiceTrade.findUniqueOrThrow({ where: { id, userId } });
    // fn은 잠금 안에서 실행할 작업이다. 주문을 만들 때도 단계를 바꿀 때도 같은 거래를 동시에 수정하지 못하게 한다.
    return fn(tx, trade);
  });
}

/** 요청한 단계나 버전이 현재 거래와 다르거나 결제 확인 중이면 변경을 거부하고 거래를 다시 열도록 안내한다. */
export function checkStage(trade: PracticeTrade, status: string, version: number) {
  if (trade.status !== status || trade.version !== version || trade.paymentPending)
    throw new AppError(
      409,
      '단계가 바뀌었거나 결제 결과 확인이 필요합니다. 거래를 다시 열어 주세요.',
      'STAGE_CHANGED',
    );
}

/** 결제 방식과 시각을 기록할 값을 만든다. 지원한 사용자는 작업을 시작하고 직접 의뢰한 사용자는 예시 납품을 바로 검수한다. */
export function paid(kind: string, provider: 'MOCK' | 'TOSS') {
  if (kind === 'APPLY') return { provider, paidAt: new Date(), status: 'ACTIVE' };
  return {
    provider,
    paidAt: new Date(),
    status: 'DELIVERED',
    delivery: '합의한 범위에 맞춰 작업을 마쳤습니다. 계약 내용과 납품 범위를 확인해 주세요.',
  };
}

/** 거래 금액에 수수료율 10%를 적용해 완료 상태와 정산 시각, 수수료, 순지급액을 계산한다. */
function settle(trade: PracticeTrade) {
  const { feeAmount, netAmount } = settlementAmounts(trade.amount, 10);
  return { status: 'COMPLETED', settledAt: new Date(), fee: feeAmount, net: netAmount };
}

/** 요청한 동작이 현재 단계와 역할에 맞는지 확인하고 개인 거래에 저장할 변경값을 만든다. */
function advance(trade: PracticeTrade, input: PracticeAction): Prisma.PracticeTradeUpdateInput {
  const { version } = input;
  switch (input.action) {
    case 'SIGN':
      checkStage(trade, 'SIGNING', version);
      return { status: 'SIGNED', signer: input.name };
    // 이 경로의 PAY는 서버에서 결제 완료를 가정한다. 카드 결제는 practice.payment.ts에서 승인을 별도로 확인한다.
    case 'PAY':
      checkStage(trade, 'SIGNED', version);
      return { ...paid(trade.kind, 'MOCK'), orderId: null, orderAt: null };
    // 지원한 회원이 납품하면 예시 의뢰인이 즉시 승인한 것으로 처리한다. 직접 의뢰한 회원은 직접 검수해야 정산된다.
    case 'DELIVER':
      checkStage(trade, 'ACTIVE', version);
      if (trade.kind !== 'APPLY') throw new AppError(409, '지원한 계약에서만 납품할 수 있습니다.');
      return { ...settle(trade), delivery: input.message };
    case 'APPROVE':
      checkStage(trade, 'DELIVERED', version);
      if (trade.kind !== 'DIRECT') throw new AppError(409, '직접 의뢰한 계약에서만 검수할 수 있습니다.');
      return settle(trade);
    // 상대의 별점과 후기는 개인 거래 안에서만 보여 줄 예시로 함께 저장한다.
    case 'REVIEW':
      checkStage(trade, 'COMPLETED', version);
      return {
        status: 'REVIEWED',
        rating: input.rating,
        comment: input.comment,
        partnerRating: 5,
        partnerComment:
          trade.kind === 'APPLY'
            ? '기한과 작업 범위에 맞춘 납품 안내를 잘 받았습니다.'
            : '요청 사항이 명확했고 검수가 빨라 작업을 잘 마쳤습니다.',
      };
  }
}

/** 거래를 잠근 상태에서 다음 단계로 변경하고 버전을 하나 올린다. 같은 화면에서 보낸 중복 요청은 이전 버전으로 걸러진다. */
export function act(userId: string, id: string, input: PracticeAction) {
  return locked(userId, id, async (tx, trade) => {
    const change = advance(trade, input);
    return present(
      await tx.practiceTrade.update({
        where: { id, userId },
        data: { ...change, version: { increment: 1 } },
      }),
    );
  });
}
