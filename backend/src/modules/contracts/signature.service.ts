/*
 * modules/contracts 폴더는 계약 조건 협상과 서명부터 작업 진행, 납품과 정산까지 담당한다.
 * 현재 계약 조건에 대한 동의를 기록하고 두 당사자의 서명이 모두 모이면 결제를 열어 준다.
 */

import { AppError } from '../../middleware/error.middleware.js';
import type { SignInput } from './contract.schema.js';
import { ensurePayable } from './contract.terms.js';
import { ensureVersion, updateContract } from './contract.transaction.js';
import { prepareSignatureImage } from './signature.image.js';

/** 당사자가 확인한 현재 버전에 한 번씩만 서명을 저장한다. 첫 서명은 상대방에게, 양측 서명 완료는 두 사람에게 알린다. */
export async function signContract(userId: string, id: string, input: SignInput) {
  // 손상된 새 그림은 저장하지 않는다. 이미지 확인을 먼저 마쳐 DB 잠금을 짧게 유지한다.
  if (input.drawing && !(await prepareSignatureImage(input.drawing))) {
    throw new AppError(400, '서명 이미지를 읽을 수 없습니다. 다시 그려 주세요.');
  }
  return updateContract(id, userId, async (tx, contract) => {
    ensureVersion(contract, input.version);
    if (contract.status !== 'SIGNING') throw new AppError(409, '지금은 서명할 수 없습니다.');
    ensurePayable(contract.amount);
    const { version, name, drawing } = input;
    // 예전 버전에 남긴 서명은 현재 금액에 동의했다는 뜻이 아니므로 현재 버전에 속한 서명만 센다.
    const signatures = await tx.signature.findMany({
      where: { contractId: id, version },
      select: { signerId: true },
    });
    if (signatures.some((s) => s.signerId === userId)) throw new AppError(409, '이미 서명하셨습니다.');
    const signature = await tx.signature.create({
      data: { contractId: id, signerId: userId, version, name, drawing },
    });
    // signatures는 이번 서명을 넣기 전에 읽었다. 한 건이 있었다면 방금 두 번째 서명이 끝났다.
    const bothSigned = signatures.length === 1;
    const result = await tx.contract.update({
      where: { id },
      data: { status: bothSigned ? 'SIGNED' : 'SIGNING' },
    });
    return {
      result,
      notice: {
        both: bothSigned,
        type: 'CONTRACT_SIGNED',
        title: '계약 서명 알림',
        message: bothSigned
          ? '양측 서명이 완료되었습니다.'
          : '상대방이 서명했습니다. 계약을 확인해 주세요.',
        eventKey: 'signature:' + signature.id,
      },
    };
  });
}
