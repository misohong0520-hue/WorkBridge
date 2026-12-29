/*
 * modules/contracts 폴더는 계약 조건 협상과 서명부터 작업 진행, 납품과 정산까지 담당한다.
 * 이 파일은 회원 간 계약의 체결 여부를 확인하고, 회원 계약과 개인 거래에 공통인 한글 PDF를 작성한다.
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
type MemberSignature = { name: string; signedAt: Date; drawing: string | null };
type PracticeSignature = { name: string; automatic: boolean; drawing: null };
type Signature = MemberSignature | PracticeSignature;
type DocumentData = {
  id: string;
  terms: string;
  title: string;
} & (
  | { version: number; client: MemberSignature; worker: MemberSignature }
  | { version: null; client: PracticeSignature; worker: PracticeSignature }
);

type PrintedSignature = Signature & {
  image: Awaited<ReturnType<typeof prepareSignatureImage>>;
};

const nameTop = 29;
const nameSize = 12;

/** 자필 그림 옆에서는 이름 칸이 좁아진다. 실제 줄바꿈 높이를 재서 이름과 서명 안내가 겹치지 않게 한다. */
function measureSignature(doc: PDFKit.PDFDocument, signer: PrintedSignature) {
  const { left, right } = doc.page.margins;
  const width = doc.page.width - left - right;
  const name = signer.name.replace(/\s+/g, ' ');
  const nameWidth = width - (signer.drawing ? 192 : 28);
  const nameHeight = doc.fontSize(nameSize).heightOfString(name, { width: nameWidth });
  // 그림이 있으면 하단에 원본 대조 값이나 그림을 읽지 못한 이유까지 한 줄 더 표시한다.
  const footerHeight = signer.drawing ? 42 : 22;
  const height = Math.max(signer.drawing ? 120 : 86, nameTop + nameHeight + 6 + footerHeight);
  return { signer, name, nameWidth, width, height, footerHeight };
}

/** 개인 거래는 본인의 입력과 예시 상대의 자동 처리를 구분한다. 회원 간 계약에는 저장된 서명 시각을 표시한다. */
function signatureCaption(signer: Signature) {
  if ('automatic' in signer) return signer.automatic ? '예시 상대 · 자동 서명' : '본인 · 서명 완료';
  const date = signer.signedAt.toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
    dateStyle: 'long',
    timeStyle: 'medium',
  });
  return '전자서명 완료 · ' + date + ' (KST)';
}

/** 역할과 이름, 서명 정보와 선택한 자필 그림을 한 구역에 그린다. y는 종이 위에서부터 내려온 거리다. */
function drawSignature(
  doc: PDFKit.PDFDocument,
  role: string,
  layout: ReturnType<typeof measureSignature>,
) {
  const { signer, name, nameWidth, width, height, footerHeight } = layout;
  const { left } = doc.page.margins;
  const y = doc.y;
  doc.roundedRect(left, y, width, height, 6).lineWidth(0.7).stroke('#bccbdd');
  doc
    .fontSize(10)
    .fillColor('#2359bf')
    .text(role, left + 14, y + 12);
  doc
    .fontSize(nameSize)
    .fillColor('#14263d')
    .text(name, left + 14, y + nameTop, { width: nameWidth });
  doc
    .fontSize(9)
    .fillColor('#45576a')
    .text(signatureCaption(signer), left + 14, y + height - footerHeight);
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
  const clientLayout = measureSignature(doc, client);
  const workerLayout = measureSignature(doc, worker);
  const space = clientLayout.height + gap + workerLayout.height;
  const bottom = doc.page.height - doc.page.margins.bottom;
  if (doc.y + gap + space > bottom) doc.addPage();
  else doc.y += gap;
  drawSignature(doc, '의뢰인', clientLayout);
  doc.y += gap;
  drawSignature(doc, '프리랜서', workerLayout);
}

/** 여러 장을 인쇄해도 서명란이 어느 계약에 속하는지 알 수 있도록 각 장 아래에 계약 번호와 쪽수를 남긴다. */
function numberPages(doc: PDFKit.PDFDocument, contract: string) {
  const { count } = doc.bufferedPageRange();
  if (count < 2) return;
  for (let index = 0; index < count; index++) {
    const page = doc.switchToPage(index);
    const y = page.height - 34;
    const position = `${index + 1} / ${count}`;
    // 여백에서 자동 줄바꿈을 허용하면 빈 페이지가 추가될 수 있다.
    doc.fontSize(9).fillColor('#45576a').text(contract, page.margins.left, y, { lineBreak: false });
    const x = page.width - page.margins.right - doc.widthOfString(position);
    doc.text(position, x, y, { lineBreak: false });
  }
}

/** 개인 거래와 회원 간 체결본을 제목에서 구분하고 조건과 서명을 A4 문서로 작성해 PDF 전체를 Buffer로 반환한다. */
export async function renderContractPdf(data: DocumentData) {
  // 이미지 처리는 당사자·계약 버전을 확인하고 DB 조회를 끝낸 뒤에만 실행한다.
  const client = data.client.drawing ? await prepareSignatureImage(data.client.drawing) : null;
  const worker = data.worker.drawing ? await prepareSignatureImage(data.worker.drawing) : null;
  const heading = data.version === null ? '업무 위탁 계약서 · 개인 거래' : '업무 위탁 계약서';
  const version = data.version === null ? '' : '     ·     제' + data.version + '안';
  const contract = '계약 번호 ' + data.id + version;
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 50,
      bufferPages: true,
      info: { Title: heading, Author: 'WorkBridge' },
    });
    // PDFKit이 보내는 조각을 순서대로 모은다. 중간 오류는 호출자에게 전달해 불완전한 파일 전송을 막는다.
    const chunks: Buffer[] = [];
    doc.on('error', reject);
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.font(font).fillColor('#2359bf').fontSize(11).text('WorkBridge     /     계약 관리');
    doc.moveDown().fillColor('#14263d').fontSize(23).text(heading);
    doc.fontSize(11).text(contract);
    doc.moveDown().fontSize(14).text(data.title);
    doc.moveDown().fontSize(11).fillColor('#283a4b').text(data.terms, { lineGap: 4 });
    drawSignatures(doc, { ...data.client, image: client }, { ...data.worker, image: worker });
    numberPages(doc, contract);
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
