/*
 * modules/estimates 폴더는 공고 초안의 기능과 수량을 검토하고 견적을 산출해 예산에 반영한다.
 * 이 파일은 초안 소유권과 버전을 검사하고 분석 결과의 합계를 다시 계산해 저장한 뒤 선택한 견적만 예산으로 적용한다.
 */

import { analyzeDraft } from '../../integrations/ai/ai.client.js';
import { inspectWork } from '../../integrations/ai/estimate.scope.js';
import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { lockProject } from '../projects/project.lock.js';
import { calculateEstimate, resolveWork, validateStoredEstimate } from './estimate.rules.js';
import type { CreateEstimateInput } from './estimate.schema.js';

const reuseWindowMs = 24 * 60 * 60 * 1000;

/** 초안이 바뀌어 분석을 다시 해야 하는 경우에 공통으로 사용할 409 오류를 만든다. */
function staleDraft() {
  return new AppError(409, '초안이 변경되었습니다. 저장한 뒤 다시 분석해 주세요.');
}

/** 본인이 작성 중인 미삭제 공고에서 분석에 필요한 필드만 읽는다. 버전이 다르거나 설명이 비어 있으면 분석을 막는다. */
async function loadDraft(userId: string, projectId: string, version?: number) {
  const draft = await withActor(userId, (tx) =>
    tx.project.findFirst({
      where: { id: projectId, ownerId: userId, status: 'DRAFT', deletedAt: null },
      select: { title: true, description: true, skills: true, version: true },
    }),
  );
  if (!draft) throw new AppError(404, '작성 중인 내 초안만 분석할 수 있습니다.');
  if (version !== undefined && draft.version !== version) throw staleDraft();
  if (!draft.description.trim()) throw new AppError(422, '의뢰 내용을 먼저 입력해 주세요.');
  return draft;
}

/** 현재 초안에서 인식한 기능과 버전을 함께 반환해 사용자가 분석 전에 작업 범위를 검토할 수 있게 한다. */
export async function previewEstimate(userId: string, projectId: string) {
  const draft = await loadDraft(userId, projectId);
  return { version: draft.version, ...inspectWork(draft) };
}

/**
 * 선택한 기능이 초안에서 인식된 항목인지 확인하고 분석을 실행한다.
 * 기능명·수량·단위가 일치한 결과만 저장한다. 같은 초안에 동일한 결과가 이미 있으면 해당 기록을 반환한다.
 */
export async function createEstimate(userId: string, projectId: string, input: CreateEstimateInput) {
  const { version } = input;
  const draft = await loadDraft(userId, projectId, version);
  const work = resolveWork(draft, input.work);
  // 분석이 진행될 때는 공고 수정을 막지 않는다. 응답은 잠금을 잡기 전에 검증한다.
  const output = await analyzeDraft(draft, work);
  const { items, total } = calculateEstimate(output, work);
  // 분석 중 수정·게시됐을 수 있으므로 잠근 공고의 소유자, 버전, 초안 여부를 다시 확인한다.
  return withActor(userId, async (tx) => {
    const { project, now } = await lockProject(tx, projectId);
    if (project.ownerId !== userId || project.version !== version || project.status !== 'DRAFT')
      throw staleDraft();
    // 같은 버전에서 동일한 결과가 동시에 도착해도 공고를 잠근 뒤 비교하므로 이력이 중복되지 않는다.
    const existing = await tx.estimate.findFirst({
      where: {
        projectId,
        projectVersion: version,
        source: output.source,
        items: { equals: items },
        total,
        appliedAt: null,
        createdAt: { gt: new Date(now.getTime() - reuseWindowMs) },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (existing) return { estimate: existing, reused: true };
    const estimate = await tx.estimate.create({
      data: { projectId, projectVersion: version, items, total, source: output.source },
    });
    return { estimate, reused: false };
  });
}

/** 견적을 만든 버전과 일치하는 본인 초안에만 합계를 반영한다. 초안 버전을 올리고 견적 적용 시각도 함께 저장한다. */
export function applyEstimate(userId: string, id: string) {
  return withActor(userId, async (tx) => {
    const estimate = await tx.estimate.findFirst({
      where: { id, project: { ownerId: userId, deletedAt: null } },
    });
    if (!estimate) throw new AppError(404, '견적을 찾지 못했습니다.');
    if (estimate.appliedAt) throw staleDraft();
    validateStoredEstimate(estimate);
    const { projectId, projectVersion, total } = estimate;
    // 버전 검사와 예산 변경을 한 쿼리로 처리한다. 다른 요청이 먼저 반영됐다면 변경된 행이 0건이다.
    const changed = await tx.project.updateMany({
      where: {
        id: projectId,
        version: projectVersion,
        ownerId: userId,
        status: 'DRAFT',
        deletedAt: null,
      },
      data: { budget: total, version: { increment: 1 } },
    });
    if (!changed.count) throw staleDraft();
    await tx.estimate.update({ where: { id }, data: { appliedAt: new Date() } });
    return { budget: total, version: projectVersion + 1 };
  });
}
