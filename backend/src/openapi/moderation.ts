/*
 * openapi는 API 입력과 응답을 문서화한다. 화면에서 쓰는 API 타입도 이 규격에서 만든다.
 * 회원이 제출하는 신고와 담당자의 회원 관리, 처리 이력 조회 규격을 관리한다.
 */

import { z } from 'zod';

import {
  decisionSchema,
  fileSchema,
  memberQuery,
  pageSchema,
  queueQuery,
  reportStatus,
  restrictionSchema,
} from '../modules/moderation/moderation.schema.js';
import { profileIdSchema } from '../modules/profile/profile.schema.js';
import { endpoint, timestamp } from './registry.js';

const tag = '회원과 신고';
const params = z.object({ id: profileIdSchema });
const member = z.object({
  id: z.string(),
  name: z.string(),
  profile: z.object({ role: z.enum(['CLIENT', 'FREELANCER']) }).nullable(),
});
const memberRow = member
  .extend({ createdAt: timestamp, restriction: z.object({ restrictedAt: timestamp }).nullable() })
  .meta({ id: 'MemberInfo' });
const report = z
  .object({
    id: z.string(),
    target: member,
    reason: z.string(),
    result: z.string().nullable(),
    status: reportStatus,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  .meta({ id: 'Report' });
const reports = z.object({ items: z.array(report), total: z.int() });
const history = z.array(
  z
    .object({
      id: z.string(),
      actor: z.object({ name: z.string() }),
      reason: z.string(),
      action: z.string(),
      createdAt: timestamp,
    })
    .meta({ id: 'AuditRecord' }),
);

/** 신고 등록과 본인 내역, 관리자 검토와 이용 제한, 대상별 변경 이력을 별도 경로로 등록한다. */
export function registerModeration() {
  endpoint({
    method: 'post',
    tag,
    path: '/reports',
    summary: '회원 신고 접수',
    body: fileSchema,
    result: report,
    success: 201,
  });
  endpoint({
    method: 'get',
    tag,
    path: '/me/reports',
    summary: '내 신고 내역',
    query: pageSchema,
    result: reports,
  });
  endpoint({
    method: 'get',
    tag,
    path: '/admin/reports',
    summary: '신고 검토 목록',
    query: queueQuery,
    result: reports,
  });
  endpoint({
    method: 'patch',
    tag,
    path: '/admin/reports/{id}',
    params,
    summary: '신고 처리 및 종결',
    body: decisionSchema,
    result: report,
  });
  endpoint({
    method: 'get',
    tag,
    path: '/admin/members',
    summary: '회원 검색',
    query: memberQuery,
    result: z.object({ items: z.array(memberRow), total: z.int() }),
  });
  endpoint({
    method: 'patch',
    tag,
    path: '/admin/members/{id}/restriction',
    params,
    summary: '회원 이용 제한 또는 해제',
    body: restrictionSchema,
    result: z.object({ restricted: z.boolean() }),
  });
  for (const area of ['reports', 'members']) {
    endpoint({
      method: 'get',
      tag,
      path: '/admin/' + area + '/{id}/history',
      params,
      summary: '최근 처리 기록',
      result: history,
    });
  }
}
