/*
 * modules/applications 폴더는 공고별 지원서 접수와 의뢰인의 선정·거절을 담당한다.
 * 이 파일은 지원자 본인과 공고 소유자가 조회할 수 있는 범위를 정하고 응답에 필요한 필드만 고른다.
 */

import type { Prisma } from '../../generated/prisma/client.js';
import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { assertOwner } from '../projects/project.lock.js';

// Prisma의 select에서 true로 고른 값만 읽는다. 화면에 필요한 지원자 정보에 이메일 등 비공개 항목은 넣지 않는다.
export const applicationFields = {
  id: true,
  projectId: true,
  freelancerId: true,
  amount: true,
  duration: true,
  message: true,
  status: true,
  rejectionReason: true,
  createdAt: true,
  freelancer: { select: { id: true, name: true, image: true } },
  project: { select: { id: true, title: true, status: true } },
  contract: { select: { id: true } },
} as const;

// 위 조회 항목을 바꾸면 반환 타입도 함께 바뀌도록 Prisma가 타입을 계산한다.
type ApplicationRow = Prisma.ApplicationGetPayload<{ select: typeof applicationFields }>;

/** 중첩된 계약 정보를 contractId로 펼친다. 아직 연결된 계약이 없으면 null로 표시한다. */
export function presentApplication({ contract, ...application }: ApplicationRow) {
  return { ...application, contractId: contract?.id ?? null };
}

/** 요청자 권한으로 조건에 맞는 지원서를 최신순으로 읽는다. 제출 시각이 같으면 ID로 순서를 정한다. */
async function getApplications(actorId: string, where: Prisma.ApplicationWhereInput) {
  const rows = await withActor(actorId, (tx) =>
    tx.application.findMany({
      where,
      select: applicationFields,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }),
  );
  return rows.map(presentApplication);
}

/** 지원자 ID를 조회 권한과 검색 조건에 모두 사용해 자신이 낸 지원서만 가져온다. */
export function getMyApplications(freelancerId: string) {
  return getApplications(freelancerId, { freelancerId });
}

/** 삭제되지 않은 공고의 소유자만 지원서를 열람할 수 있다. 목록 조회에도 같은 소유자 조건을 적용한다. */
export async function getProjectApplications(ownerId: string, projectId: string) {
  const project = await withActor(ownerId, (tx) =>
    tx.project.findUnique({
      where: { id: projectId, deletedAt: null },
      select: { ownerId: true },
    }),
  );
  if (!project) throw new AppError(404, '프로젝트를 찾을 수 없습니다.', 'PROJECT_NOT_FOUND');
  assertOwner(project, ownerId);
  return getApplications(ownerId, { projectId, project: { ownerId } });
}
