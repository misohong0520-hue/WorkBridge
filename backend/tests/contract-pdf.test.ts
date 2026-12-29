/*
 * backend/tests는 실제 회원이나 거래를 건드리지 않고 서버 규칙을 확인한다.
 * 가상의 이름과 단색 그림으로 서명란의 줄바꿈과 쪽수, 서명 이미지와 개인 거래의 자동 서명 표시를 검사한다.
 */

import { createHash } from 'node:crypto';

import PDFDocument from 'pdfkit';
import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';

import { renderContractPdf } from '../src/modules/contracts/contract.pdf.js';
import { prepareSignatureImage } from '../src/modules/contracts/signature.image.js';
import { practicePdf } from '../src/modules/practice-trades/practice.pdf.js';

// 이 검사는 계약서 출력에 필요한 값만 직접 만들고 회원 조회나 DB 연결을 하지 않는다.
vi.mock('../src/lib/prisma.js', () => ({}));
vi.mock('../src/modules/chat/chat.service.js', () => ({}));
const practiceDetail = vi.hoisted(() => vi.fn());
vi.mock('../src/modules/practice-trades/practice.service.js', () => ({ detail: practiceDetail }));

const signedAt = new Date('2026-12-29T03:30:00Z');
const terms = '예약 내역 조회와 변경 이력 화면을 제작합니다.';

describe('개인 거래 계약서 PDF', () => {
  it.each(['APPLY', 'DIRECT'])(
    '%s 거래에서 역할에 맞춰 본인 서명과 자동 서명을 구분한다',
    async (kind) => {
      // 후기 작성 시각이나 거래 버전은 서명 날짜나 계약안 번호로 출력하면 안 된다.
      practiceDetail.mockResolvedValueOnce({
        id: 'practice-1',
        kind,
        title: '예약 화면',
        scope: terms,
        amount: 550000,
        duration: 8,
        status: 'REVIEWED',
        version: 5,
        updatedAt: signedAt.toISOString(),
        signer: '본인 이름',
        counterpart: '상대 이름',
      });
      // 실제 PDF를 만들면서 글꼴에 맞게 인코딩하기 직전의 문구와 표시 순서를 확인한다.
      const text = vi.spyOn(PDFDocument.prototype, 'text');
      try {
        const pdf = await practicePdf('member', 'practice-1');
        expect(pdf.toString('ascii', 0, 5)).toBe('%PDF-');
        const lines = text.mock.calls.map(([value]) => value);
        const member = ['본인 이름', '본인 · 서명 완료'];
        const example = ['상대 이름', '예시 상대 · 자동 서명'];
        expect(lines.slice(lines.indexOf('의뢰인'))).toEqual([
          '의뢰인',
          ...(kind === 'APPLY' ? example : member),
          '프리랜서',
          ...(kind === 'APPLY' ? member : example),
        ]);
        expect(lines).toContain('업무 위탁 계약서 · 개인 거래');
        expect(lines).toContain('계약 번호 practice-1');
        expect(lines).toContain('예약 화면');
        expect(lines.join('\n')).toMatch(/550,000원.*8일/);
        expect(lines.join('\n')).toContain(terms);
      } finally {
        text.mockRestore();
      }
    },
  );

  it('단계만 바뀌고 본인 서명자 이름이 누락된 거래는 거부한다', async () => {
    practiceDetail.mockResolvedValueOnce({ status: 'SIGNED', signer: null });
    await expect(practicePdf('member', 'practice-2')).rejects.toMatchObject({ status: 409 });
  });
});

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

  it('60자 이름이 여러 줄이어도 자필 서명 유무와 관계없이 안내 문구와 겹치지 않는다', async () => {
    const client = 'W'.repeat(10) + ' ' + 'W'.repeat(40) + ' ' + 'W'.repeat(8);
    const worker = 'W'.repeat(15) + (' ' + 'W'.repeat(14)).repeat(3);
    const positions: number[] = [];
    const original = PDFDocument.prototype.text;
    // PDFKit이 실제로 줄을 바꾼 뒤 이름이 끝난 위치와 다음 한 줄짜리 안내의 시작 위치를 비교한다.
    const text = vi.spyOn(PDFDocument.prototype, 'text').mockImplementation(function (
      this: PDFKit.PDFDocument,
      ...args
    ) {
      Reflect.apply(original, this, args);
      const [value] = args;
      if (value === client || value === worker) positions.push(this.y);
      if (typeof value === 'string' && value.startsWith('전자서명 완료'))
        positions.push(this.y - this.currentLineHeight(true));
      return this;
    });
    try {
      await renderContractPdf({
        id: 'contract-name-test',
        title: '예약 화면 제작',
        terms,
        version: 1,
        client: { name: client, drawing: null, signedAt },
        worker: { name: worker, drawing: await drawing(240, 60), signedAt },
      });
      expect(positions).toHaveLength(4);
      expect(positions[0]).toBeLessThan(positions[1]);
      expect(positions[2]).toBeLessThan(positions[3]);
    } finally {
      text.mockRestore();
    }
  });

  it('계약서가 여러 장이면 서명 페이지까지 계약 번호와 전체 쪽수를 인쇄한다', async () => {
    const text = vi.spyOn(PDFDocument.prototype, 'text');
    try {
      const { pages } = await documentWith(null, null, (terms + '\n').repeat(80));
      expect(pages.length).toBeGreaterThan(1);
      const lines = text.mock.calls.map(([value]) => value);
      // 첫 장 본문의 번호와 구분해 각 장의 아래 여백에 찍힌 번호와 쪽수를 확인한다.
      const footer = lines.slice(-pages.length * 2);
      for (let page = 1; page <= pages.length; page++) {
        expect(footer[(page - 1) * 2]).toMatch(/^계약 번호 contract-pdf-test\s+·\s+제2안$/);
        expect(footer[page * 2 - 1]).toBe(`${page} / ${pages.length}`);
      }
    } finally {
      text.mockRestore();
    }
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
