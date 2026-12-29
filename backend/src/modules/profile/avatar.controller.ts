/*
 * modules/profile 폴더는 회원의 기본 정보와 활동별 공개 프로필, 사진·포트폴리오를 관리하고 프리랜서 검색을 제공한다.
 * 이 파일은 사진 등록 요청에서 현재 회원과 업로드 파일을 꺼내고, 사진 조회 요청에는 저장소의 반환 방식에 맞춰 응답한다.
 */

import type { RequestHandler } from 'express';

import { getProfileImage, updateProfileImage } from './avatar.service.js';
import { profileIdSchema } from './profile.schema.js';

/** 로그인한 회원의 ID와 첨부한 사진을 전달하고 저장된 새 프로필 사진 주소를 반환한다. */
export const postAvatar: RequestHandler = async (req, res) => {
  res.json(await updateProfileImage(req.user.id, req.file));
};

/** 경로에서 회원 ID를 검사한 뒤 사진을 조회한다. 주소를 받으면 해당 주소로 이동시키고 파일을 받으면 이미지 형식을 지정해 전송한다. */
export const getAvatar: RequestHandler = async (req, res) => {
  const { image, contentType } = await getProfileImage(profileIdSchema.parse(req.params.id));
  if (typeof image === 'string') {
    res.redirect(image);
    return;
  }
  res.type(contentType).send(image);
};
