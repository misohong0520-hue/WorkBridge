/*
 * modules/contracts 폴더는 계약 조건 협상과 서명부터 작업 진행, 납품과 정산까지 담당한다.
 * 이 파일은 거래 이력의 순지급액을 읽고 새 정산에 적용할 수수료와 지급액을 원 단위로 계산한다.
 */

/** 저장된 순지급액이 0원이어도 그대로 반환한다. 순지급액을 따로 기록하지 않던 과거 정산에만 총액을 적용한다. */
export function settlementNetAmount(settlement: { amount: number; netAmount: number | null }) {
  return settlement.netAmount ?? settlement.amount;
}

/**
 * 총액과 계약 당시 수수료율로 수수료와 순지급액을 계산한다. 양의 정수 금액과 허용된 적용률이 아니면 RangeError를 던진다.
 * 수수료의 1원 미만은 버리고 예전 계약에 기록된 수수료율 0%도 그대로 사용한다.
 */
export function settlementAmounts(amount: number, feeRate: number) {
  if (
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    amount > 1_000_000_000 ||
    ![0, 10].includes(feeRate)
  ) {
    throw new RangeError('정산 금액 또는 수수료율을 확인해 주세요.');
  }
  // 예를 들어 1,005원에서 10%를 떼면 100.5원 중 100원만 수수료로 잡아 905원이 남는다.
  const feeAmount = Math.floor((amount * feeRate) / 100);
  return { amount, feeRate, feeAmount, netAmount: amount - feeAmount };
}
