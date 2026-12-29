/*
 * openapi는 API 입력과 응답을 문서화한다. 화면에서 쓰는 API 타입도 이 규격에서 만든다.
 * 공고의 지원 절차와 구분되는 회원 간 직접 의뢰의 통신 규격을 정의한다.
 */

import { z } from 'zod';

import { invitationSchema } from '../modules/invitations/invitation.schema.js';
import { resourceId } from '../modules/projects/project.schema.js';
import { endpoint, timestamp } from './registry.js';

const tag = '직접 의뢰';
const invitation = z
  .object({
    id: resourceId,
    projectId: resourceId,
    title: z.string(),
    clientId: resourceId,
    freelancerId: resourceId,
    clientName: z.string(),
    freelancerName: z.string(),
    message: z.string(),
    status: z.enum(['PENDING', 'ACCEPTED', 'WITHDRAWN', 'DECLINED', 'EXPIRED']),
    createdAt: timestamp,
    contractId: resourceId.nullable(),
  })
  .meta({ id: 'Invitation' });

/** 내 의뢰 목록, 새 요청의 조건, 개별 의뢰에 대한 응답 경로와 입력 형식을 등록한다. */
export function registerInvitations() {
  endpoint({
    method: 'get',
    path: '/me/invitations',
    tag,
    summary: '내가 주고받은 직접 의뢰',
    result: z.array(invitation),
  });
  endpoint({
    method: 'post',
    path: '/invitations',
    tag,
    body: invitationSchema,
    success: 201,
    summary: '내 모집 공고에 프리랜서 한 명을 직접 초대',
    result: z.object({ id: resourceId }),
  });
  for (const [path, summary] of [
    ['accept', '의뢰 수락과 선정, 다른 지원자 거절, 계약 협상 시작'],
    ['decline', '받은 의뢰 거절'],
    ['withdraw', '답변 전 보낸 의뢰 취소'],
  ]) {
    endpoint({
      method: 'post',
      path: '/invitations/{id}/' + path,
      tag,
      summary,
      params: z.object({ id: resourceId }),
      result: z.object({ contractId: resourceId.nullable() }),
    });
  }
}
