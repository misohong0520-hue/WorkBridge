/*
 * modules/estimates 폴더는 공고 초안의 기능과 수량을 검토하고 견적을 산출해 예산에 반영한다.
 * 이 파일은 초안 소유권과 버전을 검사하고 분석 결과의 합계를 다시 계산해 저장한 뒤 선택한 견적만 예산으로 적용한다.
 */

import { analyzeDraft } from '../../integrations/ai/ai.client.js';
import { estimateOutput } from '../../integrations/ai/estimate.schema.js';
import { suggestWork, type WorkItems } from '../../integrations/ai/estimate.scope.js';
import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { amountSchema } from '../contracts/contract.schema.js';
import { lockProject } from '../projects/project.lock.js';

/** 외부 응답의 각 항목을 검증하고 수량과 단가를 곱해 합산한다. 합계가 허용 범위를 벗어나면 422로 중단한다. */
export function calculateEstimate(output: unknown) {
  const { items } = estimateOutput.parse(output);
  // 합계는 모델이 제시한 수치에 의존하지 않고 검증을 마친 개별 항목에서 직접 계산한다.
  const total = items.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
  if (!amountSchema.safeParse(total).success)
    throw new AppError(422, '견적 합계가 허용 범위를 넘었습니다.');
  return { items, total };
}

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
  return { version: draft.version, work: suggestWork(draft) };
}

/**
 * 선택한 기능이 초안에서 인식된 항목인지 확인하고 분석을 실행한다.
 * 요청한 기능명이나 수량과 결과가 다르면 저장하지 않는다. 일치하면 단위와 설명을 붙여 해당 버전의 견적으로 저장한다.
 */
export async function createEstimate(
  userId: string,
  projectId: string,
  version: number,
  work?: WorkItems,
) {
  const draft = await loadDraft(userId, projectId, version);
  const suggestions = suggestWork(draft);
  // 목록에서 일부 기능을 빼는 것은 허용한다. 초안에서 찾지 못한 기능이 하나라도 추가됐다면 분석을 시작하지 않는다.
  if (work?.some((w) => !suggestions.some((s) => s.name === w.name)))
    throw new AppError(422, '초안의 기능 목록을 다시 확인해 주세요.');
  // 외부 응답을 기다리는 동안 공고를 수정할 수 있도록 먼저 분석을 마치고 아래 저장 단계에서 잠금을 잡는다.
  const output = await analyzeDraft(draft, work);
  const result = calculateEstimate(output);
  // 결과가 요청 순서와 달라도 이름과 수량이 맞으면 된다. 예를 들어 지점 2개를 요청했는데 1개만 계산했다면 저장하지 않는다.
  if (
    work &&
    (work.length !== result.items.length ||
      work.some((w) => !result.items.some((i) => i.name === w.name && i.quantity === w.quantity)))
  )
    throw new AppError(502, '분석 결과의 범위가 달라요. 다시 시도해 주세요.');
  const { total } = result;
  // 수량과 단가에 원래 요청의 단위를 다시 붙여 화면에서 한 건과 한 시간의 비용을 구별할 수 있게 한다.
  const items = result.items.map((i) => ({
    ...i,
    unit: work?.find((w) => w.name === i.name)?.unit ?? '건',
    description: i.name + ' 기능 구현 및 검증',
  }));
  // 분석 중 수정·게시됐을 수 있으므로 잠근 공고의 소유자, 버전, 초안 여부를 다시 확인한다.
  return withActor(userId, async (tx) => {
    const { project } = await lockProject(tx, projectId);
    if (project.ownerId !== userId || project.version !== version || project.status !== 'DRAFT')
      throw staleDraft();
    return tx.estimate.create({
      data: { projectId, projectVersion: version, items, total, source: output.source },
    });
  });
}

/** 견적을 만든 버전과 일치하는 본인 초안에만 합계를 반영한다. 초안 버전을 올리고 견적 적용 시각도 함께 저장한다. */
export function applyEstimate(userId: string, id: string) {
  return withActor(userId, async (tx) => {
    const estimate = await tx.estimate.findFirst({
      where: { id, project: { ownerId: userId, deletedAt: null } },
    });
    if (!estimate) throw new AppError(404, '견적을 찾지 못했습니다.');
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
