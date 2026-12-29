/*
 * modules/contracts 폴더는 계약 조건 협상과 서명부터 작업 진행, 납품과 정산까지 담당한다.
 * 이 파일은 세션과 경로에서 계약 당사자와 처리 대상을 읽고, 서비스가 돌려준 계약·제안·납품 정보를 응답으로 보낸다.
 */

import type { Request, Response } from 'express';

import { contractPdf } from './contract.pdf.js';
import { idSchema } from './contract.schema.js';
import * as contracts from './contract.service.js';
import * as delivery from './delivery.service.js';
import * as negotiation from './negotiation.service.js';
import * as offers from './offer.service.js';
import * as progress from './progress.service.js';
import * as signatures from './signature.service.js';

/** 세션 회원이 의뢰인이나 프리랜서로 참여한 계약 요약을 최근 변경순으로 응답한다. */
export async function getContracts(req: Request, res: Response) {
  res.json(await contracts.getContracts(req.user.id));
}

/** 계약 ID를 검증하고 당사자에게 상세 정보를 보낸다. 서명과 거래 내역이 캐시에 남지 않도록 지정한다. */
export async function getContract(req: Request, res: Response) {
  const contractId = idSchema.parse(req.params.id);
  res.set('Cache-Control', 'private, no-store');
  res.json(await contracts.getContract(req.user.id, contractId));
}

/** 검증한 제안 조건과 계약 ID를 전달하고 새 버전의 제안을 201로 응답한다. */
export async function createOffer(req: Request, res: Response) {
  const contractId = idSchema.parse(req.params.id);
  res.status(201).json(await offers.createOffer(req.user.id, contractId, req.body));
}

/** 경로의 제안 ID와 로그인한 회원 ID로 수락을 요청한 뒤 서명 단계에 들어간 계약을 반환한다. */
export async function acceptOffer(req: Request, res: Response) {
  const offerId = idSchema.parse(req.params.id);
  res.json(await offers.acceptOffer(req.user.id, offerId));
}

/** 제안 하나만 거절한다. 양쪽 회원은 같은 계약에서 새로운 제안을 보낼 수 있다. */
export async function rejectOffer(req: Request, res: Response) {
  const offerId = idSchema.parse(req.params.id);
  res.json(await offers.rejectOffer(req.user.id, offerId));
}

/** 계약 번호와 협상 종료 사유를 전달한다. 재모집 여부는 서비스에서 판단한다. */
export async function endNegotiation(req: Request, res: Response) {
  const contractId = idSchema.parse(req.params.id);
  res.json(await negotiation.endNegotiation(req.user.id, contractId, req.body));
}

/** 공고 번호는 URL에서, 협상 중에 필요한 계약 번호는 요청 본문에서 읽는다. */
export async function cancelProject(req: Request, res: Response) {
  const projectId = idSchema.parse(req.params.id);
  res.json(await negotiation.cancelProject(req.user.id, projectId, req.body));
}

/** 계약 ID와 동의한 버전, 서명 정보를 전달하고 양측의 서명 여부가 반영된 계약을 반환한다. */
export async function signContract(req: Request, res: Response) {
  const contractId = idSchema.parse(req.params.id);
  res.json(await signatures.signContract(req.user.id, contractId, req.body));
}

/** 당사자 확인을 마친 PDF만 내려보내고 서명된 파일의 캐시 저장을 막는다. */
export async function downloadContractPdf(req: Request, res: Response) {
  const contractId = idSchema.parse(req.params.id);
  const pdf = await contractPdf(req.user.id, contractId);
  res
    .set('Cache-Control', 'private, no-store')
    .attachment('WorkBridge-contract.pdf')
    .type('application/pdf')
    .send(pdf);
}

/** 선택한 계약의 작업 진행 기록을 최신순으로 전달한다. */
export async function listProgress(req: Request, res: Response) {
  const contractId = idSchema.parse(req.params.id);
  res.json(await progress.listProgress(req.user.id, contractId));
}

/** 프리랜서가 입력한 진행률과 메모를 저장하고 새 기록을 반환한다. */
export async function recordProgress(req: Request, res: Response) {
  const contractId = idSchema.parse(req.params.id);
  res.status(201).json(await progress.recordProgress(req.user.id, contractId, req.body));
}

/** 계약에 새 납품본을 제출하고 저장된 납품 정보와 201 상태 코드를 돌려준다. */
export async function createDelivery(req: Request, res: Response) {
  const contractId = idSchema.parse(req.params.id);
  res.status(201).json(await delivery.createDelivery(req.user.id, contractId, req.body));
}

/** 화면에서 선택한 납품본에 수정 사유를 남기기 위해 납품 번호를 전달한다. */
export async function requestRevision(req: Request, res: Response) {
  const deliveryId = idSchema.parse(req.params.id);
  res.status(201).json(await progress.requestRevision(req.user.id, deliveryId, req.body.reason));
}

/** 검수한 납품 버전을 전달한다. 본문이 없을 때의 처리 기준은 납품 서비스가 결정한다. */
export async function completeContract(req: Request, res: Response) {
  const contractId = idSchema.parse(req.params.id);
  res.json(await delivery.completeContract(req.user.id, contractId, req.body?.version));
}
