/*
 * modules/moderation은 신고와 회원 관리를 담당한다.
 * 이 파일은 신고를 접수하고 담당자의 결정을 검증해 공개 결과와 내부 이력을 한 번에 저장한다.
 */

import { Prisma } from '../../generated/prisma/client.js';
import { withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { reviewableBy, withModerator } from './moderation.access.js';
import { reportFields } from './moderation.query.js';
import { canReviewReport, type Decision, publicResult, type ReportInput } from './moderation.schema.js';

/** 타인의 프로필만 신고할 수 있다. 같은 신고자가 같은 대상에게 접수한 미종결 건은 DB에서 한 건만 허용한다. */
export async function fileReport(actorId: string, input: ReportInput) {
  if (input.targetId === actorId) throw new AppError(400, '자기 자신을 신고할 수 없습니다.');
  try {
    return await withActor(actorId, async (tx) => {
      await tx.profile.findUniqueOrThrow({
        where: { userId: input.targetId },
        select: { userId: true },
      });
      return tx.report.create({ data: { ...input, reporterId: actorId }, select: reportFields });
    });
  } catch (error) {
    // 동시에 접수해도 미종결 신고에 대한 고유 제약이 중복을 막는다. 기존 신고에서 상태를 확인하도록 안내한다.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError(409, '이 회원에 대한 신고가 이미 접수되어 있습니다.', 'REPORT_PENDING');
    }
    throw error;
  }
}

/** 신고 단계가 달라졌을 때는 새 상태에서 이전에 작성한 사유를 재사용하지 않도록 거절한다. */
function reportConflict() {
  return new AppError(409, '최신 신고 상태와 처리 단계를 다시 확인해 주세요.', 'REPORT_CONFLICT');
}

/** 당사자가 아닌 담당자의 결정만 기록한다. 같은 신고에 대한 동시 결정은 처음 성공한 한 건만 이력을 남긴다. */
export function reviewReport(actorId: string, id: string, input: Decision) {
  return withModerator(actorId, 'REPORTS', async (tx) => {
    const where = { id, ...reviewableBy(actorId) };
    const report = await tx.report.findFirstOrThrow({ where, select: { status: true } });
    if (!canReviewReport(report.status, input)) throw reportConflict();

    // 조회와 저장 사이에 다른 담당자가 결정했다면 수정 건수가 0이다. 이 경우 감사 이력을 추가하지 않는다.
    const saved = await tx.report.updateMany({
      where: { ...where, status: report.status },
      data: { status: input.status, result: publicResult(input) },
    });
    if (!saved.count) throw reportConflict();
    await tx.auditEntry.create({
      data: { targetId: id, actorId, action: 'REPORT:' + input.status, reason: input.reason },
    });
    return tx.report.findUniqueOrThrow({ where: { id }, select: reportFields });
  });
}
