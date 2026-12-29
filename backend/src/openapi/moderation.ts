/*
 * openapi는 API 입력과 응답을 문서화한다. 화면에서 쓰는 API 타입도 이 규격에서 만든다.
 * 회원과 담당자의 상태별 조회, 신고 결정, 이용 제한 및 처리 이력의 입력과 응답을 정의한다.
 */

import { z } from 'zod';

import {
  decisionSchema,
  fileSchema,
  memberQuery,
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
    description:
      '다른 회원의 프로필을 신고합니다. 같은 대상에 대해 종결되지 않은 본인 신고가 있으면 409를 반환합니다.',
    body: fileSchema,
    result: report,
    success: 201,
  });
  endpoint({
    method: 'get',
    tag,
    path: '/me/reports',
    summary: '내 신고 내역과 공개된 처리 결과',
    description:
      '본인이 제출한 신고만 상태별로 한 페이지에 20건씩 조회합니다. 검토·종결 메모는 공개하지 않습니다.',
    query: queueQuery,
    result: reports,
  });
  endpoint({
    method: 'get',
    tag,
    path: '/admin/reports',
    summary: '신고 검토 목록',
    description:
      'REPORTS 권한이 필요합니다. 본인이 신고자 또는 대상인 건을 제외하고 한 페이지에 20건씩 조회합니다.',
    query: queueQuery,
    result: reports,
  });
  endpoint({
    method: 'patch',
    tag,
    path: '/admin/reports/{id}',
    params,
    summary: '신고 처리 및 종결',
    description:
      'REPORTS 권한이 필요합니다. 화면에서 확인한 expectedStatus가 바뀌었거나 단계가 맞지 않으면 409를 반환합니다. 조치·기각 사유만 신고자에게 공개합니다. 회원 이용 제한은 별개입니다.',
    body: decisionSchema,
    result: report,
  });
  endpoint({
    method: 'get',
    tag,
    path: '/admin/members',
    summary: '회원 이름 또는 ID와 이용 상태로 검색',
    description:
      'MEMBERS 권한이 필요합니다. 이름 일부 또는 정확한 ID로 검색하며 state는 ACTIVE(이용 중) 또는 RESTRICTED(이용 제한 중)입니다. 한 페이지에 20건씩 반환합니다.',
    query: memberQuery,
    result: z.object({ items: z.array(memberRow), total: z.int() }),
  });
  endpoint({
    method: 'patch',
    tag,
    path: '/admin/members/{id}/restriction',
    params,
    summary: '회원 이용 제한 또는 해제',
    description:
      'MEMBERS 권한으로 다른 회원에게만 적용합니다. 같은 상태를 다시 요청하면 409를 반환합니다. 제한 시 기존 세션과 실시간 연결을 종료합니다.',
    body: restrictionSchema,
    result: z.object({ restricted: z.boolean() }),
  });
  for (const area of ['reports', 'members']) {
    endpoint({
      method: 'get',
      tag,
      path: '/admin/' + area + '/{id}/history',
      params,
      summary: area === 'reports' ? '신고 처리 이력' : '회원 이용 제한·해제 이력',
      description:
        area === 'reports'
          ? 'REPORTS 권한으로 자신이 관련되지 않은 신고의 최근 조치 100건까지 조회합니다.'
          : 'MEMBERS 권한으로 다른 회원의 최근 조치 100건까지 조회합니다.',
      result: history,
    });
  }
}
