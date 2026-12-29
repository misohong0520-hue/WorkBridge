/*
 * modules/contracts 폴더는 계약 조건 협상과 서명부터 작업 진행, 납품과 정산까지 담당한다.
 * 제안 수락과 서명에 공통으로 쓰는 금액 조건을 확인하고 수락 시점의 계약 내용을 문장으로 고정한다.
 */

import { AppError } from '../../middleware/error.middleware.js';
import { contractAmountSchema, type OfferInput } from './contract.schema.js';

/**
 * 계약 금액이 비었거나 현재 결제 범위를 벗어나면 409로 중단하고 새 제안을 안내한다.
 * 최소 결제액이 도입되기 전에 저장한 계약도 서명 전에 조건을 다시 정할 수 있다.
 */
export function ensurePayable(amount: number | null) {
  if (!contractAmountSchema.safeParse(amount).success)
    throw new AppError(
      409,
      '카드 결제가 가능한 금액으로 조건을 다시 제안해 주세요. 최소 금액은 100원입니다.',
    );
}

type TermsInput = Pick<OfferInput, 'amount' | 'duration' | 'scope'> & {
  projectTitle: string;
  clientName: string;
  freelancerName: string;
  feeRate: number;
};

/** 나중에 이름이나 공고가 바뀌어도 서명할 때 본 조건을 그대로 읽을 수 있도록 한 번만 문안을 만든다. */
export function buildContractTerms(input: TermsInput) {
  const { amount, duration, scope, projectTitle, clientName, freelancerName, feeRate } = input;
  return [
    '프로젝트 · ' + projectTitle,
    '의뢰인 · ' + clientName + '\n프리랜서 · ' + freelancerName,
    '작업 범위\n' + scope,
    '계약 금액 ' +
      amount.toLocaleString('ko-KR') +
      '원 · 대금 보관일로부터 ' +
      duration +
      '일 이내 납품',
    '양측이 서명하고 의뢰인이 결제를 완료하면 작업을 시작합니다. 프리랜서가 납품한 결과물을 의뢰인이 검수하고 승인하면 정산 금액이 확정됩니다.',
    feeRate === 10
      ? '검수 승인 시 계약 총액의 10%를 수수료로 차감합니다. 1원 미만은 버립니다.'
      : '기존 계약 조건에 따라 수수료가 없습니다.',
    '결제와 정산은 서비스 내 기록으로만 처리합니다.',
  ].join('\n\n');
}
