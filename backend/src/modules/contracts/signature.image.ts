/*
 * modules/contracts는 양측이 동의한 조건과 서명을 관리한다.
 * 이 파일은 자필 서명을 저장하기 전과 PDF에 넣기 전에 PNG를 실제로 읽어 확인한다.
 */

import { createHash } from 'node:crypto';

import sharp from 'sharp';

import { signSchema } from './contract.schema.js';

// 짧은 파일도 압축을 풀면 커질 수 있다. 서명 패드보다 넉넉하게 두되 처리할 픽셀 수에 상한을 둔다.
const maxPixels = 2_000_000;
const pngDataUrl = signSchema.shape.drawing.unwrap();

/** 원본은 그대로 두고 인쇄용 그림과 원본 대조 값을 만든다. 읽을 수 없는 이전 자료는 null로 구분한다. */
export async function prepareSignatureImage(drawing: string) {
  if (!pngDataUrl.safeParse(drawing).success) return null;
  const encoded = drawing.slice(drawing.indexOf(',') + 1);
  const original = Buffer.from(encoded, 'base64');
  if (original.toString('base64') !== encoded) return null;

  try {
    // 투명한 캔버스에 그린 선이 흰 종이에서도 보이게 하고, 가로세로 비율을 유지한다.
    const png = await sharp(original, { limitInputPixels: maxPixels, failOn: 'warning' })
      .flatten({ background: 'white' })
      .resize({ width: 600, height: 240, fit: 'inside', withoutEnlargement: true })
      .png()
      .toBuffer();
    return { png, hash: createHash('sha256').update(original).digest('hex') };
  } catch {
    // 개인 서명 원본과 디코더 오류를 로그에 남기지 않는다.
    return null;
  }
}
