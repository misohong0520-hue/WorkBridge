/*
 * modules/contracts 폴더는 계약 조건 협상과 서명부터 작업 진행, 납품과 정산까지 담당한다.
 * 이 파일은 여러 계약 변경 작업이 공유하는 당사자 확인, 행 잠금, 알림 저장과 소켓 전송 순서를 관리한다.
 */

import type { Contract, Prisma } from '../../generated/prisma/client.js';
import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { emitChat, emitCreated } from '../../realtime/notification.socket.js';
import { notify } from '../notifications/notification.service.js';

type Transaction = Prisma.TransactionClient;

/** 요청자가 확인한 버전과 저장된 버전이 다르면 409로 중단해 이전 화면의 결정이 새 조건에 적용되는 일을 막는다. */
export function ensureVersion(contract: Pick<Contract, 'version'>, version: number) {
  if (contract.version !== version)
    throw new AppError(409, '계약 조건이 바뀌었습니다. 최신 제안을 확인해 주세요.');
}

// T는 호출한 곳에서 필요한 결과의 타입이다. 예를 들어 제안 등록은 제안, 서명은 계약을 돌려주면서 알림 처리 방식은 공유한다.
type Update<T> = {
  result: T;
  sequence?: number;
  notice?: {
    both?: boolean;
    link?: string;
    type: string;
    title: string;
    message: string;
    eventKey: string;
  };
};

/** 요청자가 의뢰인이면 프리랜서 ID를, 프리랜서이면 의뢰인 ID를 돌려준다. 제3자의 접근은 403으로 막는다. */
export function getCounterparty(contract: Pick<Contract, 'clientId' | 'freelancerId'>, actorId: string) {
  if (contract.clientId === actorId) return contract.freelancerId;
  if (contract.freelancerId === actorId) return contract.clientId;
  throw new AppError(403, '계약 당사자만 접근할 수 있습니다.');
}

/** 요청자가 참여한 계약 행을 잠근 뒤 최신 계약 정보와 알림을 받을 상대방 ID를 함께 반환한다. */
async function lockContract(tx: Transaction, id: string, actorId: string) {
  // 같은 계약에 대한 두 서명, 제안 변경, 중복 승인·정산을 한 번에 하나씩 처리한다.
  await tx.$queryRaw`SELECT id FROM contracts WHERE id = ${id} AND (client_id = ${actorId} OR freelancer_id = ${actorId}) FOR UPDATE`;
  const contract = await tx.contract.findUnique({ where: { id } });
  if (!contract) throw new AppError(404, '계약을 찾지 못했습니다.');
  const recipientId = getCounterparty(contract, actorId);
  return { contract, recipientId };
}

/**
 * 계약을 잠근 상태에서 전달받은 변경 함수를 실행하고, 그 결과에 안내가 있으면 같은 트랜잭션에 저장한다.
 * 호출자에게는 업무 결과만 돌려주고 소켓 전송에 필요한 정보는 여기서 처리한다.
 */
export async function updateContract<T>(
  id: string,
  actorId: string,
  change: (tx: Transaction, contract: Contract, recipientId: string) => Promise<Update<T>>,
): Promise<T> {
  const { result, alerts, contract, sequence } = await withActor(actorId, async (tx) => {
    const { contract, recipientId } = await lockContract(tx, id, actorId);
    // change는 각 서비스가 넘긴 함수다. 여기서 실행해야 잠금을 기다리는 동안 바뀐 계약 상태를 보고 결정할 수 있다.
    const { result, notice, sequence } = await change(tx, contract, recipientId);
    if (!notice) return { result, contract, sequence, alerts: [] };
    // 지정된 이동 경로가 없으면 계약 상세로 연결한다. 양측 안내가 필요한 경우에만 요청자도 수신자에 추가한다.
    const { both, link = '/contracts/' + id, ...fields } = notice;
    const recipients = both ? [recipientId, actorId] : [recipientId];
    const alerts = await notify(
      tx,
      recipients.map((idOfUser) => ({ ...fields, recipientId: idOfUser, link })),
    );
    return { result, alerts, contract, sequence };
  });
  // 저장이 끝난 뒤에만 알린다. 알림을 받은 화면이 바로 조회해도 변경된 계약을 볼 수 있다.
  if (alerts.length) emitCreated(alerts);
  if (sequence) emitChat('chat:changed', contract, sequence);
  return result;
}
