/*
 * frontend/e2e/helpers는 브라우저 시나리오에서 반복되는 준비 작업을 모은다.
 * 이 파일은 통계·문의·직접 의뢰 검사에 필요한 계정과 공고를 임시 API에서 준비한다.
 */

import { randomUUID } from 'node:crypto';

import { expect, type Page } from '@playwright/test';
import { z } from 'zod';

export const tradeWeb = 'http://localhost:3101';

/** 모듈 형식이 다른 서버의 검증 함수를 동적으로 불러온다. 실행기가 만든 임시 DB만 허용한다. */
export async function getTradeDatabaseUrl(role: 'app' | 'owner') {
  const { tradeDatabaseUrl } = await import('../../../backend/tests/trade-database.js');
  return tradeDatabaseUrl(role);
}

/** 해당 창의 로그인 쿠키를 공유해 임시 서버에 요청하고, 준비가 실패하면 화면 검사 전에 멈춘다. */
export async function postTrade(page: Page, path: string, data?: object) {
  // 하위 폴더에서 설정 없이 직접 실행해도 다른 서버에 가입 요청을 보내지 않는다.
  await getTradeDatabaseUrl('app');
  const response = await page.request.post('http://localhost:4101/api/' + path, {
    headers: { Origin: tradeWeb },
    data,
  });
  await expect(response).toBeOK();
  return response;
}

/** 창마다 새 이메일로 가입하고 활동별 프로필을 등록한다. 가입 응답에 회원 번호가 없으면 중단한다. */
async function register(page: Page, role: 'CLIENT' | 'FREELANCER', name: string, bio: string) {
  const signup = await postTrade(page, 'auth/sign-up/email', {
    name,
    email: randomUUID() + '@workbridge.test',
    password: randomUUID(),
  });
  const { user } = z.object({ user: z.object({ id: z.string().min(1) }) }).parse(await signup.json());
  const fields =
    role === 'CLIENT'
      ? { companyName: '공방', industry: '교육' }
      : { category: '개발', skills: ['React'], yearsExperience: 2, hourlyRate: 50000 };
  await postTrade(page, 'v1/me/profile', { role, bio, ...fields });
  return user.id;
}

/** 두 창에 검사별 이름과 소개를 지정하고 직접 의뢰를 보낼 때 필요한 프리랜서 번호를 반환한다. */
export async function registerTradeMembers(
  client: Page,
  worker: Page,
  members: { clientName: string; workerName: string; bio: string },
) {
  await register(client, 'CLIENT', members.clientName, members.bio);
  return register(worker, 'FREELANCER', members.workerName, members.bio);
}

/** 새 공고를 게시하고 상세 화면과 의뢰 발송에 쓸 공고 번호와 게시 후 버전을 확인해 돌려준다. */
export async function publishTradeProject(page: Page, title: string, description: string) {
  const draft = await postTrade(page, 'v1/projects', {
    title,
    description,
    category: '개발',
    budget: 300000,
    duration: 7,
    deadline: new Date(Date.now() + 7 * 86400000).toISOString(),
  });
  const { id } = z.object({ id: z.string().min(1) }).parse(await draft.json());
  const published = await postTrade(page, 'v1/projects/' + id + '/publish');
  const { version } = z.object({ version: z.number().int() }).parse(await published.json());
  return { id, version };
}
