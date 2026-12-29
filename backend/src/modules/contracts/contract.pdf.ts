/*
 * modules/contracts 폴더는 계약 조건 협상과 서명부터 작업 진행, 납품과 정산까지 담당한다.
 * 이 파일은 현재 계약 버전에 양측이 서명했는지 확인하고 한글 문안과 서명 기록을 담은 PDF를 만든다.
 */

import { createRequire } from 'node:module';

import PDFDocument from 'pdfkit';

import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { participant } from '../chat/chat.service.js';
import { prepareSignatureImage } from './signature.image.js';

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

type PrintedSignature = Signature & {
  image: Awaited<ReturnType<typeof prepareSignatureImage>>;
};

/** 서명 그림과 원본 대조 값을 넣을 때만 추가 공간을 확보한다. */
function signatureHeight(signer: Signature) {
  return signer.drawing ? 120 : 86;
}

/** 한 사람의 이름, 한국 시각, 선택한 자필 서명을 한 구역에 그린다. y는 종이 위에서부터 내려온 거리다. */
function drawSignature(doc: PDFKit.PDFDocument, role: string, signer: PrintedSignature) {
  const { left, right } = doc.page.margins;
  const width = doc.page.width - left - right;
  const y = doc.y;
  const height = signatureHeight(signer);
  const date = signer.signedAt.toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
    dateStyle: 'long',
    timeStyle: 'medium',
  });
  doc.roundedRect(left, y, width, height, 6).lineWidth(0.7).stroke('#bccbdd');
  doc
    .fontSize(10)
    .fillColor('#2359bf')
    .text(role, left + 14, y + 12);
  const nameWidth = signer.drawing ? width - 192 : width - 28;
  doc
    .fontSize(12)
    .fillColor('#14263d')
    .text(signer.name.replace(/\s+/g, ' '), left + 14, y + 29, { width: nameWidth });
  doc
    .fontSize(9)
    .fillColor('#45576a')
    .text('전자서명 완료 · ' + date + ' (KST)', left + 14, y + height - (signer.drawing ? 42 : 22));
  if (signer.image) {
    doc.image(signer.image.png, left + width - 164, y + 14, {
      fit: [150, 60],
      align: 'center',
      valign: 'center',
    });
    doc.fontSize(8).text('자필 서명 원본 SHA-256 · ' + signer.image.hash, left + 14, y + height - 22);
  } else if (signer.drawing) {
    // 손상된 과거 서명이 있어도 이름과 시각 및 다른 당사자의 정상 서명은 그대로 제공한다.
    doc.fontSize(9).text('저장된 자필 서명 이미지를 표시할 수 없습니다.', left + 14, y + height - 22);
  }
  doc.x = left;
  doc.y = y + height;
}

/** 두 사람의 서명이 페이지 경계에서 갈라지지 않도록 먼저 필요한 전체 높이를 확인한다. */
function drawSignatures(doc: PDFKit.PDFDocument, client: PrintedSignature, worker: PrintedSignature) {
  const gap = 12;
  const space = signatureHeight(client) + gap + signatureHeight(worker);
  const bottom = doc.page.height - doc.page.margins.bottom;
  if (doc.y + gap + space > bottom) doc.addPage();
  else doc.y += gap;
  drawSignature(doc, '의뢰인', client);
  doc.y += gap;
  drawSignature(doc, '프리랜서', worker);
}

/** 계약 번호·버전·조건과 양측 서명 기록을 A4 문서로 작성하고, 생성이 끝나면 PDF 전체를 Buffer로 반환한다. */
export async function renderContractPdf(data: DocumentData) {
  // 이미지 처리는 당사자·계약 버전을 확인하고 DB 조회를 끝낸 뒤에만 실행한다.
  const client = data.client.drawing ? await prepareSignatureImage(data.client.drawing) : null;
  const worker = data.worker.drawing ? await prepareSignatureImage(data.worker.drawing) : null;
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
    drawSignatures(doc, { ...data.client, image: client }, { ...data.worker, image: worker });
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
