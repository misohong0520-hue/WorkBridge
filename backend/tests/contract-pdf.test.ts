/*
 * backend/tests는 실제 회원이나 거래를 건드리지 않고 서버 규칙을 확인한다.
 * 이 파일은 가상의 이름과 단색 그림으로 계약서에 넣은 서명 이미지와 페이지 배치를 검사한다.
 */

import { createHash } from 'node:crypto';

import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';

import { renderContractPdf } from '../src/modules/contracts/contract.pdf.js';
import { prepareSignatureImage } from '../src/modules/contracts/signature.image.js';

// 이 검사는 계약서 출력에 필요한 값만 직접 만들고 회원 조회나 DB 연결을 하지 않는다.
vi.mock('../src/lib/prisma.js', () => ({}));
vi.mock('../src/modules/chat/chat.service.js', () => ({}));

const signedAt = new Date('2026-12-29T03:30:00Z');
const terms = '예약 내역 조회와 변경 이력 화면을 제작합니다.';

/** 실제 자필을 사용하지 않고 서로 다른 크기의 투명 배경 PNG를 메모리에서 만든다. */
async function drawing(width: number, height: number) {
  const png = await sharp({ create: { width, height, channels: 4, background: '#2a4b8f80' } })
    .png()
    .toBuffer();
  return 'data:image/png;base64,' + png.toString('base64');
}

/** 완성된 PDF에서 글꼴과 그림을 구분해 인쇄용 이미지의 수와 크기를 확인할 수 있게 한다. */
async function documentWith(client: string | null, worker: string | null, text = terms) {
  const pdf = await renderContractPdf({
    id: 'contract-pdf-test',
    title: '예약 화면 제작',
    terms: text,
    version: 2,
    client: { name: '의뢰인 서명', drawing: client, signedAt },
    worker: { name: '작업자 서명', drawing: worker, signedAt },
  });
  const source = pdf.toString('latin1');
  return {
    images: source.match(/\/Subtype\s*\/Image\b/g) ?? [],
    pages: source.match(/\/Type\s*\/Page\b/g) ?? [],
    source,
  };
}

describe('계약서 PDF 자필 서명', () => {
  it('두 당사자가 이름만 입력해도 문서를 발급한다', async () => {
    const pdf = await documentWith(null, null);
    expect(pdf.pages).toHaveLength(1);
    expect(pdf.images).toHaveLength(0);
  });

  it('긴 문안 뒤에 두 사람의 그림을 각각 삽입하고 캔버스 비율을 유지한다', async () => {
    const pdf = await documentWith(
      await drawing(300, 80),
      await drawing(240, 60),
      (terms + '\n').repeat(90),
    );
    expect(pdf.pages.length).toBeGreaterThan(1);
    expect(pdf.images).toHaveLength(2);
    expect(pdf.source).toContain('/Width 300');
    expect(pdf.source).toContain('/Height 80');
    expect(pdf.source).toContain('/Width 240');
    expect(pdf.source).toContain('/Height 60');
  });

  it('손상된 과거 그림 한 건이 있어도 다른 당사자의 그림은 보존한다', async () => {
    const pdf = await documentWith('data:image/png;base64,iVBORw0KGgoAAAAA', await drawing(120, 40));
    expect(pdf.images).toHaveLength(1);
    expect(pdf.source).toContain('/Width 120');
  });

  it('인쇄용 그림을 줄여도 원본 대조 값은 처음 서명한 PNG를 기준으로 계산한다', async () => {
    const url = await drawing(1200, 300);
    const result = await prepareSignatureImage(url);
    if (!result) throw Error('올바른 PNG를 읽을 수 없습니다.');
    const original = Buffer.from(url.split(',')[1], 'base64');
    expect(result.hash).toBe(createHash('sha256').update(original).digest('hex'));
    expect(await sharp(result.png).metadata()).toMatchObject({
      width: 600,
      height: 150,
      hasAlpha: false,
    });
  });

  it('작게 압축되어 있어도 200만 픽셀을 넘는 그림은 거절한다', async () => {
    const oversized = await drawing(2001, 1000);
    expect(oversized.length).toBeLessThan(70_000);
    expect(await prepareSignatureImage(oversized)).toBeNull();
  });
});
