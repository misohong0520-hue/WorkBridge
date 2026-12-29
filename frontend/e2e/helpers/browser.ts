/*
 * frontend/e2e/helpers는 여러 브라우저 검사에 필요한 공통 절차를 모은다.
 * 이 파일은 가입 화면에서 첫 활동을 고르고, 지원자를 선정하거나 좁은 화면의 표시 폭을 확인한다.
 */

import { randomUUID } from 'node:crypto';

import { expect, type Page } from '@playwright/test';
import { z } from 'zod';

import { getTradeDatabaseUrl } from './trade-setup';

/** 새 이메일로 가입해 선택한 활동의 시작 화면을 확인하고 재로그인에 쓸 정보를 돌려준다. */
export async function signUp(page: Page, first: '의뢰인' | '프리랜서', name: string) {
  // 루트 설정을 거치지 않은 직접 실행에서도 임시 DB 확인 전에는 가입 화면을 열지 않는다.
  await getTradeDatabaseUrl('app');
  const email = randomUUID() + '@workbridge.test';
  const password = 'LocalTest!' + randomUUID();
  await page.goto('/sign-up');
  await page.getByLabel('이름', { exact: true }).fill(name);
  await page.getByLabel('이메일').fill(email);
  await page.getByLabel('비밀번호', { exact: true }).fill(password);
  await page.getByRole('button', { name: '회원가입', exact: true }).click();
  await expect(page.getByText(/한 계정으로 프로젝트를 의뢰하고 다른 프로젝트에 지원/)).toBeVisible();
  await page.getByRole('button', { name: new RegExp('^' + first) }).click();
  await expect(page).toHaveURL(first === '의뢰인' ? '/me/projects' : '/projects');
  await expect(page.getByLabel('내 계정 메뉴')).toBeVisible();
  return { email, password };
}

/** 수락 응답의 계약 번호로 이동했는지 확인하고 두 회원이 이후에 사용할 번호를 반환한다. */
export async function acceptApplicant(client: Page) {
  await client.getByRole('button', { name: '수락', exact: true }).click();
  // 같은 계약 화면처럼 보여도 다른 계약으로 연결될 수 있어 서버가 보낸 번호와 주소를 대조한다.
  const accepted = client.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      /^\/api\/v1\/applications\/[^/]+\/accept$/.test(new URL(response.url()).pathname),
  );
  await client.getByRole('button', { name: '수락하고 계약하기', exact: true }).click();
  const response = await accepted;
  expect(response.status()).toBe(200);
  const { contractId } = z.object({ contractId: z.string().min(1) }).parse(await response.json());
  await expect(client).toHaveURL('/contracts/' + contractId);
  return contractId;
}

/** 문서가 표시 영역을 넘으면 가로로 밀려난 너비를 픽셀 단위로 보고한다. */
export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth - root.clientWidth;
  });
  expect(overflow, '화면 밖으로 넘친 문서 너비(px)').toBeLessThanOrEqual(0);
}
