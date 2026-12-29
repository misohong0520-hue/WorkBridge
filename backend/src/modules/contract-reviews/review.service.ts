/*
 * modules/contract-reviews 폴더는 완료한 계약의 의뢰인과 프리랜서가 상대방에게 남기는 후기를 처리한다.
 * 이 파일은 계약 완료 여부와 태그·중복 작성 여부를 확인하고 후기 저장과 상대방 알림을 함께 처리한다.
 */

import { AppError } from '../../middleware/error.middleware.js';
import { updateContract } from '../contracts/contract.transaction.js';
import { reviewEventKey } from '../notifications/notification.service.js';
import { type ReviewInput, validTags } from './review.schema.js';

/** 완료한 계약에서 작성자당 한 번만 후기를 저장한다. 알림에는 상대 역할의 후기 주소를 남겨 두고 열 때 공개 여부를 다시 확인한다. */
export function createReview(userId: string, id: string, input: ReviewInput) {
  return updateContract(id, userId, async (tx, contract, targetId) => {
    if (contract.status !== 'COMPLETED')
      throw new AppError(409, '검수 완료 후 리뷰를 작성할 수 있습니다.');
    if (!validTags(contract.clientId === userId, input.tags))
      throw new AppError(400, '평가 역할에 맞는 태그를 선택해 주세요.');
    // 계약 ID와 작성자 ID를 한 쌍으로 검사한다. 상대가 먼저 후기를 썼어도 내가 쓸 한 번의 기회는 남는다.
    const review = await tx.review.findUnique({
      where: { contractId_authorId: { contractId: id, authorId: userId } },
    });
    if (review) throw new AppError(409, '이미 리뷰를 작성하셨습니다.');
    // 한 회원이 두 역할을 모두 맡을 수 있으므로 이 계약에서 상대방이 맡은 역할에 후기를 남긴다.
    const targetRole = contract.clientId === targetId ? 'CLIENT' : 'FREELANCER';
    const result = await tx.review.create({
      data: {
        ...input,
        contractId: id,
        authorId: userId,
        targetId,
        targetRole,
      },
    });
    return {
      result,
      notice: {
        type: 'REVIEW_CREATED',
        link: (targetRole === 'CLIENT' ? '/clients/' : '/freelancers/') + targetId + '#reviews',
        title: '새로운 리뷰',
        message: '거래 상대가 후기를 남겼어요.',
        eventKey: reviewEventKey(result.id),
      },
    };
  });
}
