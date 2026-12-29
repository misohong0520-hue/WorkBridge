/*
 * utils는 서버에 요청하거나 저장된 데이터를 바꾸지 않고 입력을 가공하는 함수를 모은다.
 * 기존 마켓 자료를 구별하고 공고 설명의 일부 표현만 화면 표시용으로 다듬는다.
 */

const demoPrefix = 'wb-market-';

/** 초기 마켓 계정이 직접 등록한 공고는 일반 ID를 받으므로 공고와 작성자의 ID를 함께 검사한다. */
export function isDemoRecord(id: string, ownerId?: string) {
  return id.startsWith(demoPrefix) || ownerId?.startsWith(demoPrefix) === true;
}

/** 초기에 등록한 공고 번호 형식에만 표시용 문구를 적용한다. 회원 작성 글, 확정한 계약 문안과 DB 원문은 그대로 둔다. */
export function projectDescription(id: string, description: string) {
  if (!/^wb-market-project-\d{2}$/.test(id)) return description;
  return description
    .replace('마감 규칙별 테스트를', '마감 규칙별 검증 결과를')
    .replace('테스트 스캐너를', '개발용 스캐너를')
    .replace('같은 테스트 환경에서', '동일한 환경에서')
    .replace('코드와 테스트 결과를', '코드와 검증 결과를')
    .replace('모의 실사를', '사전 실사를')
    .replace('샘플 수불 내역', '수불 내역 일부')
    .replace('샘플 원고로', '초안으로')
    .replace('잔량을 예시로 계산하고', '잔량을 사례별로 계산하고');
}
