/*
 * frontend/src/utils에는 여러 기능에서 함께 쓰는 변환 함수를 모은다.
 * 이 파일은 예산부터 견적, 계약과 정산까지 원 단위 금액을 같은 형식으로 표시한다.
 */

const numberFormat = new Intl.NumberFormat('ko-KR');

/** 금액 계산은 호출한 곳에 맡기고, 받은 숫자에 천 단위 구분 기호와 '원'을 붙인다. */
export function formatCurrency(amount: number) {
  return numberFormat.format(amount) + '원';
}
