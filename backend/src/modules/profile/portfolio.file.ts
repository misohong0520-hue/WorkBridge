/*
 * modules/profile 폴더는 회원의 기본 정보와 활동별 공개 프로필, 사진·포트폴리오를 관리하고 프리랜서 검색을 제공한다.
 * 이 파일은 사진·작업물·대화 첨부의 크기와 형식을 검사하고, 이미지가 실제로 열려야 원본을 저장 단계에 넘긴다.
 */

import { fileTypeFromBuffer } from 'file-type';
import sharp from 'sharp';

import { AppError } from '../../middleware/error.middleware.js';

export const maxPortfolioFileBytes = 5 * 1024 * 1024;
const supportedTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']);

/** 형식 정보 뒤의 이미지 본문까지 읽어 본다. 손상된 파일은 저장 전에 거절하고 내부 오류는 사용자에게 노출하지 않는다. */
async function ensureReadableImage(buffer: Buffer) {
  try {
    // 머리글만 남은 이미지도 형식 검사를 통과할 수 있다. 모든 장면을 읽되 검사 결과는 한 장면당 한 픽셀만 만든다.
    await sharp(buffer, { animated: true, failOn: 'warning' })
      .resize(1, 1, { fit: 'fill' })
      .raw()
      .toBuffer();
  } catch {
    throw new AppError(400, '이미지를 읽을 수 없습니다. 파일을 확인해 주세요.', 'BAD_FILE');
  }
}

/** 내용이 있고 5MiB 이하인 PNG·JPEG·WebP·PDF를 검사해 업로드할 원본과 형식·확장자를 반환한다. */
export async function validatePortfolioFile(file: Express.Multer.File) {
  if (!file.buffer.length || file.buffer.length > maxPortfolioFileBytes) {
    throw new AppError(400, '내용이 있는 5MB 이내의 파일을 첨부해 주세요.', 'BAD_FILE');
  }
  // 확장자를 바꾸거나 잘못된 형식을 적어 보낼 수 있다. 파일 내부에서 판별한 종류와 요청에 적힌 형식을 대조한다.
  const type = await fileTypeFromBuffer(file.buffer).catch(() => undefined);
  if (!type || !supportedTypes.has(type.mime) || file.mimetype !== type.mime) {
    throw new AppError(400, 'PNG, JPG, WebP, PDF 형식을 확인해 주세요.', 'BAD_FILE');
  }
  if (type.mime.startsWith('image/')) await ensureReadableImage(file.buffer);
  return { body: file.buffer, contentType: type.mime, extension: type.ext };
}
