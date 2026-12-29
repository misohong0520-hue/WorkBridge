/*
 * backend/tests는 서버의 업무 규칙과 API, DB, 외부 연동의 경계 조건을 검사한다.
 * 브라우저 검사 실행기가 넘긴 일회용 비밀번호로 임시 DB에 두 거래의 시작 조건을 준비한다.
 */

import { prepareMarketFixture } from './market-fixture.js';

const password = process.env.WORKBRIDGE_MARKET_TEST_PASSWORD;
if (process.env.NODE_ENV !== 'test' || !password || process.env.WORKBRIDGE_MARKET_UI !== '1')
  throw Error('브라우저 테스트 실행기 전용');

await prepareMarketFixture(password);
