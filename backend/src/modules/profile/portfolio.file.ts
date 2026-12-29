/*
 * modules/profile 폴더는 회원의 기본 정보와 활동별 공개 프로필, 사진·포트폴리오를 관리하고 프리랜서 검색을 제공한다.
 * 이 파일은 사진과 작업물 업로드에 허용할 파일 크기와 실제 파일 형식을 검사한다.
 */

import { fileTypeFromBuffer } from 'file-type';

import { AppError } from '../../middleware/error.middleware.js';

export const maxPortfolioFileBytes = 5 * 1024 * 1024;
const supportedTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']);

/** 내용이 있고 5MB 이하인 PNG·JPEG·WebP·PDF만 허용한다. 파일에서 판별한 형식이 요청과 일치하면 저장할 본문과 형식·확장자를 반환한다. */
export async function validatePortfolioFile(file: Express.Multer.File) {
  if (!file.buffer.length || file.buffer.length > maxPortfolioFileBytes) {
    throw new AppError(400, '내용이 있는 5MB 이내의 파일을 첨부해 주세요.', 'BAD_FILE');
  }
  // 확장자를 바꾸거나 잘못된 형식을 적어 보낼 수 있다. 파일 내부에서 판별한 종류와 요청에 적힌 형식을 대조한다.
  const type = await fileTypeFromBuffer(file.buffer).catch(() => undefined);
  if (!type || !supportedTypes.has(type.mime) || file.mimetype !== type.mime) {
    throw new AppError(400, 'PNG, JPG, WebP, PDF 형식을 확인해 주세요.', 'BAD_FILE');
  }
  return { body: file.buffer, contentType: type.mime, extension: type.ext };
}
