/*
 * modules/profile 폴더는 회원의 기본 정보와 활동별 공개 프로필, 사진·포트폴리오를 관리하고 프리랜서 검색을 제공한다.
 * 이 파일은 본인에게 필요한 계정 정보와 역할별 공개 정보를 구분한다. 받은 후기 통계와 작업물의 등록·열람 권한도 관리한다.
 */

import type { z } from 'zod';

import type { Prisma } from '../../generated/prisma/client.js';
import { download, upload } from '../../integrations/s3/s3.client.js';
import { prisma, withActor } from '../../lib/prisma.js';
import { permissionsFor } from '../../middleware/admin.middleware.js';
import { AppError } from '../../middleware/error.middleware.js';
import { validatePortfolioFile } from './portfolio.file.js';
import {
  freelancerProfileFilter,
  missingProfileFields,
  prepareProfile,
} from './profile.requirements.js';
import type { onboardingSchema, portfolioSchema, profileSchema } from './profile.schema.js';

const itemFields = { id: true, title: true, url: true, isPublic: true, contentType: true };
const userFields = { id: true, name: true, image: true };

/** 이메일과 비공개 작업물을 포함한 본인 정보에 관리 권한, 첫 활동과 각 역할에서 보완해야 할 항목을 더해 반환한다. */
export function getMe(id: string) {
  return withActor(id, async (tx) => {
    const user = await tx.user.findUniqueOrThrow({
      where: { id },
      select: {
        ...userFields,
        email: true,
        profile: {
          include: { portfolio: { select: itemFields, orderBy: { createdAt: 'desc' } } },
        },
      },
    });
    /** 지정한 역할을 기준으로 빠진 항목을 찾는다. 아직 프로필을 만들지 않았다면 빈 목록을 반환한다. */
    const fieldsFor = (role: 'CLIENT' | 'FREELANCER') =>
      user.profile
        ? missingProfileFields({ ...user.profile, role }, user.profile.portfolio.length > 0)
        : [];
    const missingClientFields = fieldsFor('CLIENT');
    const missingFreelancerFields = fieldsFor('FREELANCER');
    const missingFields =
      user.profile?.role === 'CLIENT' ? missingClientFields : missingFreelancerFields;
    return {
      ...user,
      missingFields,
      missingClientFields,
      missingFreelancerFields,
      permissions: await permissionsFor(tx, id),
    };
  });
}

/** 첫 활동에 허용된 항목을 정리해 로그인한 회원의 기본 프로필을 생성한다. */
export function createProfile(userId: string, input: z.infer<typeof onboardingSchema>) {
  return withActor(userId, (tx) =>
    tx.profile.create({ data: { ...prepareProfile(input.role, input), userId, role: input.role } }),
  );
}

/** 첫 활동은 유지하면서 의뢰인과 프리랜서 양쪽의 정보를 수정할 수 있도록 입력을 정리해 저장한다. */
export function editProfile(userId: string, input: z.infer<typeof profileSchema>) {
  return withActor(userId, async (tx) => {
    const { role } = await tx.profile.findUniqueOrThrow({ where: { userId }, select: { role: true } });
    return tx.profile.update({ where: { userId }, data: prepareProfile(role, input, true) });
  });
}

/**
 * 주어진 역할로 받은 후기를 최신순으로 조회하도록 조건을 만든다. 별점·후기 내용·태그와 작성 시각 등을 선택한다.
 * 한 계정이 두 역할로 일해도 평점은 역할별로 계산한다.
 * 역할 기록이 없던 시기의 후기는 처음 가입한 역할에서만 보여 준다.
 */
function receivedReviews(role: 'CLIENT' | 'FREELANCER') {
  return {
    where: { OR: [{ targetRole: role }, { targetRole: null, target: { profile: { role } } }] },
    select: { id: true, rating: true, comment: true, tags: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  } satisfies Prisma.User$reviewsReceivedArgs;
}

/** 프리랜서 공개 조건을 충족한 회원의 기술·경력과 공개한 작업물만 조회하고 프리랜서로 받은 후기와 평점을 붙인다. */
export async function getFreelancer(id: string) {
  const user = await prisma.user.findFirst({
    where: {
      id,
      profile: freelancerProfileFilter,
    },
    select: {
      ...userFields,
      profile: {
        select: {
          role: true,
          userId: true,
          bio: true,
          skills: true,
          career: true,
          category: true,
          yearsExperience: true,
          hourlyRate: true,
          portfolio: { where: { isPublic: true }, select: itemFields, orderBy: { createdAt: 'desc' } },
        },
      },
      reviewsReceived: receivedReviews('FREELANCER'),
    },
  });
  if (!user) throw new AppError(404, '프리랜서를 찾을 수 없습니다.');
  return reputation(user);
}

/** 선택한 역할로 받은 후기 수와 평균 별점을 계산한다. 후기가 없으면 평균을 null로 표시한다. */
function reputation<T extends { reviewsReceived: { rating: number }[] }>(user: T) {
  const reviewCount = user.reviewsReceived.length;
  // 분모는 이 역할로 받은 후기 수다. 아직 별점이 없을 때는 0점으로 오해하지 않게 평균을 비워 둔다.
  const sum = user.reviewsReceived.reduce((total, item) => total + item.rating, 0);
  return { ...user, reviewCount, averageRating: reviewCount ? sum / reviewCount : null };
}

/** 의뢰인으로 시작했거나 회사명과 업종을 모두 등록한 회원의 회사 정보와 의뢰인으로 받은 평판을 반환한다. */
export async function getClient(id: string) {
  const user = await prisma.user.findFirst({
    where: {
      id,
      profile: {
        OR: [
          { role: 'CLIENT' },
          {
            companyName: { not: null },
            industry: { not: null },
            NOT: [{ companyName: '' }, { industry: '' }],
          },
        ],
      },
    },
    select: {
      ...userFields,
      profile: { select: { bio: true, companyName: true, industry: true, website: true } },
      reviewsReceived: receivedReviews('CLIENT'),
    },
  });
  if (!user) throw new AppError(404, '의뢰인을 찾을 수 없습니다.');
  return reputation(user);
}

/** 파일과 HTTPS 링크 중 하나만 받아 본인의 포트폴리오에 등록한다. 파일은 크기와 형식 검사를 마친 뒤 업로드한다. */
export async function addPortfolio(
  userId: string,
  input: z.infer<typeof portfolioSchema>,
  file?: Express.Multer.File,
) {
  // 둘 다 보내면 true끼리, 둘 다 생략하면 false끼리 같아진다. 두 경우를 모두 거절해 한 가지 방식만 남긴다.
  if (Boolean(file) === Boolean(input.url))
    throw new AppError(400, '파일 또는 HTTPS 링크 하나를 등록해 주세요.');
  const attachment = file ? await upload(await validatePortfolioFile(file)) : undefined;
  try {
    return await withActor(userId, (tx) =>
      tx.portfolioItem.create({
        data: { userId, ...input, ...attachment?.fields },
        select: itemFields,
      }),
    );
  } catch (error) {
    // DB 저장이 실패하면 이번 요청에서 생성한 파일만 회수한다.
    await attachment?.discard().catch(() => console.error('포트폴리오 첨부 파일 정리 실패'));
    throw error;
  }
}

/** 작업물 ID와 소유자 ID가 모두 일치할 때만 공개 여부를 바꾸고 변경된 작업물 정보를 반환한다. */
export function updateVisibility(userId: string, id: string, isPublic: boolean) {
  return withActor(userId, (tx) =>
    tx.portfolioItem.update({
      where: { id, userId },
      data: { isPublic },
      select: itemFields,
    }),
  );
}

/** 공개했거나 본인이 소유한 작업물에서만 파일을 내려받는다. 접근할 수 없거나 첨부 파일이 없는 항목은 404로 처리한다. */
export async function portfolioFile(id: string, userId?: string) {
  const access = userId ? { OR: [{ isPublic: true }, { userId }] } : { isPublic: true };
  // 비회원의 빈 ID는 DB에서 로그인한 사람이 없다는 뜻이다. 접근 조건을 만족한 후에만 저장소의 실제 파일 위치를 읽는다.
  const item = await withActor(userId ?? '', (tx) =>
    tx.portfolioItem.findFirst({
      where: { id, ...access },
      select: { objectKey: true, contentType: true },
    }),
  );
  if (!item?.objectKey) throw new AppError(404, '파일을 찾을 수 없습니다.');
  return {
    result: await download(item.objectKey),
    mime: item.contentType ?? 'application/octet-stream',
  };
}
