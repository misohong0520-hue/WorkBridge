/*
 * modules/contracts 폴더는 계약 조건 협상과 서명부터 작업 진행, 납품과 정산까지 담당한다.
 * 이 파일은 현재 계약 버전에 양측이 서명했는지 확인하고 한글 문안과 서명 기록을 담은 PDF를 만든다.
 */

import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

import PDFDocument from 'pdfkit';

import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { participant } from '../chat/chat.service.js';

const font = createRequire(import.meta.url).resolve(
  'pretendard/dist/public/static/alternative/Pretendard-Regular.ttf',
);
type Signature = { name: string; signedAt: Date; drawing: string | null };
type DocumentData = {
  id: string;
  version: number;
  terms: string;
  title: string;
  client: Signature;
  worker: Signature;
};

/** 서명자 이름과 한국 시각을 적는다. 자필 서명이 있으면 이미지를 대조할 수 있도록 SHA-256으로 계산한 값을 함께 인쇄한다. */
function signature(doc: PDFKit.PDFDocument, role: string, signer: Signature) {
  // 서명자와 서명 시각이 페이지 경계에서 나뉘지 않도록 아래쪽 여백을 먼저 확인한다.
  if (doc.y > doc.page.height - 180) doc.addPage();
  const date = signer.signedAt.toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
    dateStyle: 'long',
    timeStyle: 'medium',
  });
  doc
    .moveDown()
    .fontSize(12)
    .fillColor('#17355d')
    .text(role + ' · ' + signer.name);
  doc
    .fontSize(10)
    .fillColor('#45576a')
    .text('전자서명 완료 · ' + date + ' (KST)');
  if (signer.drawing) {
    // 쉼표 앞은 PNG 형식 안내이고 뒤가 이미지 데이터다. 뒤쪽을 바이트로 복원해 같은 원본인지 대조할 값을 만든다.
    const image = Buffer.from(signer.drawing.split(',')[1], 'base64');
    doc.fontSize(8).text('자필 서명 원본 SHA-256 · ' + createHash('sha256').update(image).digest('hex'));
  }
}

/** 계약 번호·버전·조건과 양측 서명 기록을 A4 문서로 작성하고, 생성이 끝나면 PDF 전체를 Buffer로 반환한다. */
function renderContractPdf(data: DocumentData) {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 50,
      info: { Title: '업무 위탁 계약서', Author: 'WorkBridge' },
    });
    // PDFKit이 보내는 조각을 순서대로 모은다. 중간 오류는 호출자에게 전달해 불완전한 파일 전송을 막는다.
    const chunks: Buffer[] = [];
    doc.on('error', reject);
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.font(font).fillColor('#2359bf').fontSize(11).text('WorkBridge     /     계약 관리');
    doc.moveDown().fillColor('#14263d').fontSize(23).text('업무 위탁 계약서');
    doc.fontSize(11).text('계약 번호 ' + data.id + '     ·     제' + data.version + '안');
    doc.moveDown().fontSize(14).text(data.title);
    doc.moveDown().fontSize(11).fillColor('#283a4b').text(data.terms, { lineGap: 4 });
    signature(doc, '의뢰인', data.client);
    signature(doc, '프리랜서', data.worker);
    doc.end();
  });
}

/** 당사자만 계약을 조회할 수 있다. 현재 버전의 서명 두 건과 문안이 갖춰지고 발급 가능한 상태일 때만 PDF를 생성한다. */
export async function contractPdf(userId: string, id: string) {
  const row = await withActor(userId, (tx) =>
    tx.contract.findFirst({
      where: { id, ...participant(userId) },
      select: {
        status: true,
        version: true,
        clientId: true,
        freelancerId: true,
        terms: true,
        project: { select: { title: true } },
        signatures: {
          select: { name: true, signedAt: true, signerId: true, drawing: true, version: true },
        },
      },
    }),
  );
  if (!row) throw new AppError(404, '계약서를 찾을 수 없습니다.');
  /** 같은 사람이 이전 조건에 남긴 서명은 제외하도록 서명자 ID와 버전이 모두 일치하는 기록을 찾는다. */
  const signer = (who: string) =>
    row.signatures.find((s) => s.signerId === who && s.version === row.version);
  const client = signer(row.clientId),
    worker = signer(row.freelancerId);
  if (
    !client ||
    !worker ||
    !row.terms ||
    ['NEGOTIATING', 'SIGNING', 'ENDED', 'CANCELLED'].includes(row.status)
  )
    throw new AppError(409, '양측이 서명한 계약서만 내려받을 수 있습니다.');
  return renderContractPdf({
    id,
    version: row.version,
    title: row.project.title,
    terms: row.terms,
    client,
    worker,
  });
}
