/*
 * modules/contracts 폴더는 계약 조건 협상과 서명부터 작업 진행, 납품과 정산까지 담당한다.
 * 이 파일은 세션과 경로에서 계약 당사자와 처리 대상을 읽고, 서비스가 돌려준 계약·제안·납품 정보를 응답으로 보낸다.
 */

import type { Request, Response } from 'express';

import { approvalSchema, idSchema } from './contract.schema.js';
import * as service from './contract.service.js';
import * as delivery from './delivery.service.js';

/** 세션 회원이 의뢰인이나 프리랜서로 참여한 계약 요약을 최근 변경순으로 응답한다. */
export async function getContracts(req: Request, res: Response) {
  res.json(await service.getContracts(req.user!.id));
}

/** 계약 ID를 검증하고 당사자에게 상세 정보를 보낸다. 서명과 거래 내역이 캐시에 남지 않도록 지정한다. */
export async function getContract(req: Request, res: Response) {
  res.set('Cache-Control', 'private, no-store');
  res.json(await service.getContract(req.user!.id, idSchema.parse(req.params.id)));
}

/** 검증한 제안 조건과 계약 ID를 전달하고 새 버전의 제안을 201로 응답한다. */
export async function createOffer(req: Request, res: Response) {
  res.status(201).json(await service.createOffer(req.user!.id, idSchema.parse(req.params.id), req.body));
}

/** 경로의 제안 ID와 로그인한 회원 ID로 수락을 요청한 뒤 서명 단계에 들어간 계약을 반환한다. */
export async function acceptOffer(req: Request, res: Response) {
  res.json(await service.acceptOffer(req.user!.id, idSchema.parse(req.params.id)));
}

/** 계약 ID와 동의한 버전, 서명 정보를 전달하고 양측의 서명 여부가 반영된 계약을 반환한다. */
export async function signContract(req: Request, res: Response) {
  res.json(await service.signContract(req.user!.id, idSchema.parse(req.params.id), req.body));
}

/** 계약에 새 납품본을 제출하고 저장된 납품 정보와 201 상태 코드를 돌려준다. */
export async function createDelivery(req: Request, res: Response) {
  res
    .status(201)
    .json(await delivery.createDelivery(req.user!.id, idSchema.parse(req.params.id), req.body));
}

/** 의뢰인이 검수한 납품 버전을 읽어 승인 서비스로 보낸다. 본문을 생략한 경우에도 버전 허용 여부는 서비스에서 확인한다. */
export async function completeContract(req: Request, res: Response) {
  res.json(
    await delivery.completeContract(
      req.user!.id,
      idSchema.parse(req.params.id),
      approvalSchema.parse(req.body ?? {}).version,
    ),
  );
}
