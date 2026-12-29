/*
 * middleware는 개별 기능에 들어가기 전의 검사와 요청 처리 후의 오류 응답을 공통으로 맡는다.
 * 기능마다 다른 요청 본문 규칙을 Express 경로에서 동일한 방식으로 적용한다.
 */

import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';

/** Zod 스키마로 본문을 검사하고 변환된 값으로 교체한다. 실패하면 다음 기능 대신 공통 오류 처리기로 넘어간다. */
export function validate(schema: ZodType): RequestHandler {
  // 라우터를 등록할 때 검사 규칙을 선택한다. 실제 요청이 들어오면 parse가 변환한 결과를 이후 컨트롤러가 그대로 사용한다.
  return (req, _res, next) => {
    req.body = schema.parse(req.body);
    next();
  };
}
