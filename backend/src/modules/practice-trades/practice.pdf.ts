/*
 * modules/practice-trades 폴더는 예시 상대와 혼자 진행하는 거래를 회원별로 관리한다.
 * 이 파일은 서명한 본인의 거래만 읽어 조건과 역할을 계약서 PDF의 인쇄 양식에 맞춘다.
 */

import { AppError } from '../../middleware/error.middleware.js';
import { renderContractPdf } from '../contracts/contract.pdf.js';
import { detail } from './practice.service.js';

/** 저장된 거래에서 계약 내용만 추린다. 지원한 회원은 프리랜서이고 직접 의뢰한 회원은 의뢰인이다. */
export async function practicePdf(userId: string, id: string) {
  // 본인 거래를 조회한 뒤 서명을 확인하므로 타인에게는 해당 거래의 존재나 진행 단계가 드러나지 않는다.
  const trade = await detail(userId, id);
  if (trade.status === 'SIGNING' || !trade.signer?.trim())
    throw new AppError(409, '서명을 마친 뒤 계약서를 내려받을 수 있습니다.');

  const member = { name: trade.signer, automatic: false, drawing: null };
  const counterpart = { name: trade.counterpart, automatic: true, drawing: null };
  const terms = [
    '예시 상대의 서명은 자동으로 처리됩니다.',
    '',
    '계약 금액 ' +
      trade.amount.toLocaleString('ko-KR') +
      '원     ·     작업 기간 ' +
      trade.duration +
      '일',
    '',
    '업무 범위',
    trade.scope,
  ].join('\n');
  // 개인 거래의 버전과 수정 시각은 결제·후기에도 바뀌므로 계약 문안의 버전이나 서명 시각으로 표시하지 않는다.
  return renderContractPdf({
    id: trade.id,
    title: trade.title,
    terms,
    version: null,
    client: trade.kind === 'APPLY' ? counterpart : member,
    worker: trade.kind === 'APPLY' ? member : counterpart,
  });
}
