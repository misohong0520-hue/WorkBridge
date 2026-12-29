/*
 * modules/profile 폴더는 회원의 기본 정보와 활동별 공개 프로필, 사진·포트폴리오를 관리하고 프리랜서 검색을 제공한다.
 * 이 파일은 프로필 사진을 검사해 저장소에 올리고, 회원별로 현재 사용할 이미지와 화면에 표시할 주소를 관리한다.
 */

import { randomUUID } from 'node:crypto';

import { download, upload } from '../../integrations/s3/s3.client.js';
import { prisma, withActor } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.middleware.js';
import { validatePortfolioFile } from './portfolio.file.js';

/** 기본 프로필이 있는 회원의 사진을 등록하거나 교체한다. 실제 파일 형식이 업로드 정보와 일치하는 이미지만 허용한다. */
export async function updateProfileImage(userId: string, file?: Express.Multer.File) {
  if (!file || !file.mimetype.startsWith('image/'))
    throw new AppError(400, 'PNG, JPG 또는 WebP 사진을 첨부해 주세요.', 'BAD_FILE');
  const attachment = await upload(await validatePortfolioFile(file));
  try {
    return await withActor(userId, async (tx) => {
      await tx.profile.findUniqueOrThrow({ where: { userId }, select: { userId: true } });
      // upsert는 회원 ID에 해당하는 사진 정보가 없으면 만들고 있으면 교체한다. 실제 이미지 파일은 앞에서 저장소에 올렸다.
      await tx.profileAvatar.upsert({
        where: { userId },
        create: { userId, ...attachment.fields },
        update: attachment.fields,
      });
      // 사진을 교체할 때마다 주소의 버전 값을 바꿔 브라우저가 캐시한 예전 사진을 계속 보여 주지 않도록 한다.
      const image = '/api/v1/avatars/' + userId + '?v=' + randomUUID();
      return tx.user.update({ where: { id: userId }, data: { image }, select: { image: true } });
    });
  } catch (error) {
    // DB에 사진 정보를 기록하지 못하면 이번 요청에서 올린 파일의 삭제를 시도하고 원래 오류를 전달한다.
    await attachment
      .discard()
      .catch(() => console.error('프로필 사진 저장 실패 후 정리할 수 없습니다.'));
    throw error;
  }
}

/** 회원 ID로 사진의 저장 위치를 찾고 브라우저에서 표시할 이미지 또는 주소를 파일 형식과 함께 돌려준다. */
export async function getProfileImage(userId: string) {
  const avatar = await prisma.profileAvatar.findUniqueOrThrow({ where: { userId } });
  return { image: await download(avatar.objectKey, 'portfolio', true), contentType: avatar.contentType };
}
