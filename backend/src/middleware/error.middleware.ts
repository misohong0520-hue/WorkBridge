/*
 * middleware는 개별 기능에 들어가기 전의 검사와 요청 처리 후의 오류 응답을 공통으로 맡는다.
 * 업무·DB 오류와 요청 본문의 형식, 크기, 인코딩 및 첨부 오류를 브라우저가 처리할 수 있는 일관된 HTTP 응답으로 변환한다.
 */

import type { ErrorRequestHandler } from 'express';
import { MulterError } from 'multer';
import { ZodError } from 'zod';

import { Prisma } from '../generated/prisma/client.js';
export class AppError extends Error {
  /** 공개해도 되는 설명에 HTTP 상태, 오류 구분 코드와 잘못된 필드 목록을 붙인다. */
  constructor(
    public status: number,
    message: string,
    public code = 'REQUEST_ERROR',
    public fields?: string[],
  ) {
    super(message);
  }
}

/** 이미 응답을 보낸 경우에는 Express에 처리를 넘긴다. 분류되지 않은 오류는 내부 상세를 제외한 메시지로 응답한다. */
export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof AppError) {
    res.status(error.status).json({ message: error.message, code: error.code, fields: error.fields });
    return;
  }
  if (error instanceof ZodError) {
    // 화면 위에는 대표 오류 한 개를 보여 주고, 잘못된 입력칸은 모두 표시할 수 있도록 각 위치를 items.0.name 같은 경로로 돌려준다.
    const first = error.issues[0];
    res.status(400).json({
      code: 'INVALID_INPUT',
      message: /[가-힣]/.test(first.message) ? first.message : '입력값을 확인해 주세요.',
      fields: error.issues.map((i) => i.path.join('.')),
    });
    return;
  }
  if (error instanceof MulterError) {
    res.status(400).json({ code: 'BAD_FILE', message: '5MB 이내의 파일 하나만 첨부해 주세요.' });
    return;
  }
  // 대상이 사라진 경우와 중복 처리로 충돌한 경우를 구분해야 화면이 적절한 복구 방법을 안내할 수 있다.
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2025') {
      res.status(404).json({ code: 'NOT_FOUND', message: '데이터를 찾을 수 없습니다.' });
      return;
    }
    // 중복 등록, 참조 대상 변경, 동시 수정 충돌 모두 현재 상태를 다시 확인해야 하는 경우라 409로 응답한다.
    if (['P2002', 'P2003', 'P2034'].includes(error.code)) {
      res.status(409).json({ code: 'CONFLICT', message: '이미 처리되었거나 상태가 변경되었습니다.' });
      return;
    }
  }
  // Express가 거절한 요청 본문은 상태 코드를 유지하되 입력 내용이나 파서의 오류 원문은 돌려주지 않는다.
  if (error instanceof Error && 'status' in error && [400, 413, 415].includes(Number(error.status))) {
    const status = Number(error.status);
    const message =
      status === 415
        ? '지원하지 않는 문자 인코딩 또는 압축 방식입니다.'
        : '요청 형식 또는 크기를 확인해 주세요.';
    res.status(status).json({ code: 'BAD_BODY', message });
    return;
  }
  console.error(
    'Unhandled',
    error instanceof Error ? error.name : 'Error',
    error instanceof Error && 'code' in error ? error.code : '',
  );
  res.status(500).json({ code: 'INTERNAL', message: '일시적인 오류가 발생했습니다.' });
};
