/*
 * modules/profile 폴더는 회원의 기본 정보와 활동별 공개 프로필, 사진·포트폴리오를 관리하고 프리랜서 검색을 제공한다.
 * 이 파일은 내 프로필과 공개 프로필의 조회 대상을 구분하고, 프로필 변경과 작업물 등록·공개 설정·다운로드 요청에 응답한다.
 */

import type { RequestHandler } from 'express';

import { listFreelancers as searchFreelancers } from './freelancer.query.js';
import { freelancerQuerySchema, profileIdSchema } from './profile.schema.js';
import * as service from './profile.service.js';

/** 세션의 회원 ID로 본인 정보와 활동별로 더 입력해야 하는 항목, 관리 권한을 조회한다. */
export const getMe: RequestHandler = async (req, res) => {
  res.json(await service.getMe(req.user.id));
};

/** 로그인한 회원의 첫 활동과 프로필 내용을 전달하고, 생성된 프로필을 201 상태 코드와 함께 반환한다. */
export const createProfile: RequestHandler = async (req, res) => {
  res.status(201).json(await service.createProfile(req.user.id, req.body));
};

/** 검증을 마친 수정 항목을 세션의 회원 ID와 함께 전달하고 변경된 프로필을 보낸다. */
export const editProfile: RequestHandler = async (req, res) => {
  res.json(await service.editProfile(req.user.id, req.body));
};

/** 검색어와 기술, 페이지 조건을 검사한 뒤 조건에 맞는 프리랜서 목록과 전체 건수를 반환한다. */
export const listFreelancers: RequestHandler = async (req, res) => {
  res.json(await searchFreelancers(freelancerQuerySchema.parse(req.query)));
};

/** 경로의 회원 ID를 검사하고 의뢰인으로 공개할 회사 정보와 받은 후기를 조회한다. */
export const getClient: RequestHandler = async (req, res) => {
  res.json(await service.getClient(profileIdSchema.parse(req.params.id)));
};

/** 경로의 회원 ID를 검사하고 프리랜서의 기술·경력과 공개 포트폴리오, 받은 후기를 조회한다. */
export const getFreelancer: RequestHandler = async (req, res) => {
  res.json(await service.getFreelancer(profileIdSchema.parse(req.params.id)));
};

/** 작업물 ID와 현재 회원 ID를 함께 넘겨 소유권을 확인한 뒤 요청한 공개 여부를 반영한다. */
export const updateVisibility: RequestHandler = async (req, res) => {
  const id = profileIdSchema.parse(req.params.id);
  res.json(await service.updateVisibility(req.user.id, id, req.body.isPublic));
};

/** 로그인한 회원의 작업물 설명과 링크 또는 첨부 파일을 전달하고 등록된 항목을 201로 응답한다. */
export const addPortfolio: RequestHandler = async (req, res) => {
  res.status(201).json(await service.addPortfolio(req.user.id, req.body, req.file));
};

/** 로그인했다면 회원 ID도 전달해 파일 열람 권한을 확인한다. 저장소가 주소를 반환하면 그 주소로 이동시키고, 파일을 반환하면 첨부 파일로 전송한다. */
export const getFile: RequestHandler = async (req, res) => {
  const { result, mime } = await service.portfolioFile(
    profileIdSchema.parse(req.params.id),
    req.user?.id,
  );
  if (typeof result === 'string') {
    res.redirect(result);
    return;
  }
  res
    .attachment('portfolio.' + mime.split('/')[1])
    .type(mime)
    .send(result);
};
