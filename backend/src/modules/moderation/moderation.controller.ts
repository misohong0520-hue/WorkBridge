/*
 * modules/moderation은 신고와 회원 관리 요청을 처리한다.
 * 이 파일은 세션의 회원 번호와 검증한 경로·조건·본문을 조회 함수나 서비스로 전달하고 처리 결과를 응답한다.
 */

import type { RequestHandler } from 'express';

import { profileIdSchema } from '../profile/profile.schema.js';
import { changeRestriction } from './member.service.js';
import * as query from './moderation.query.js';
import { memberQuery, queueQuery } from './moderation.schema.js';
import * as service from './moderation.service.js';

/** 검증한 대상과 사유로 신고를 접수하고 201과 신고 내역을 돌려준다. */
export const fileReport: RequestHandler = async (req, res) => {
  res.status(201).json(await service.fileReport(req.user.id, req.body));
};

/** 본인이 접수한 신고만 선택한 상태와 페이지로 조회한다. */
export const myReports: RequestHandler = async (req, res) => {
  res.json(await query.myReports(req.user.id, queueQuery.parse(req.query)));
};

/** 신고 담당자가 처리할 수 있는 신고를 상태와 페이지에 맞춰 반환한다. */
export const reviewQueue: RequestHandler = async (req, res) => {
  res.json(await query.reviewQueue(req.user.id, queueQuery.parse(req.query)));
};

/** 신고 번호와 검증한 결정을 넘기고 변경된 신고를 응답한다. */
export const reviewReport: RequestHandler = async (req, res) => {
  res.json(await service.reviewReport(req.user.id, profileIdSchema.parse(req.params.id), req.body));
};

/** 회원 담당자가 입력한 이름이나 회원 번호와 이용 상태로 회원 목록을 조회한다. */
export const members: RequestHandler = async (req, res) => {
  res.json(await query.members(req.user.id, memberQuery.parse(req.query)));
};

/** 대상 회원 번호와 제한 여부, 사유를 전달하고 처리 후의 제한 상태를 반환한다. */
export const restrictMember: RequestHandler = async (req, res) => {
  res.json(await changeRestriction(req.user.id, profileIdSchema.parse(req.params.id), req.body));
};

/** 신고 번호로 해당 신고의 처리 이력만 반환한다. */
export const reportHistory: RequestHandler = async (req, res) => {
  res.json(await query.history(req.user.id, profileIdSchema.parse(req.params.id), 'REPORT'));
};

/** 회원 번호로 해당 회원의 이용 제한과 해제 이력만 반환한다. */
export const memberHistory: RequestHandler = async (req, res) => {
  res.json(await query.history(req.user.id, profileIdSchema.parse(req.params.id), 'MEMBER'));
};
