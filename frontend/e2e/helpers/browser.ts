/*
 * frontend/e2e/helpers는 여러 브라우저 검사에 필요한 공통 절차를 모은다.
 * 이 파일은 가입, 지원자 선정, 계약서 조회와 PDF 저장, 좁은 화면의 표시 폭 검사를 돕는다.
 */

import { randomUUID } from 'node:crypto';

import { expect, type Locator, type Page } from '@playwright/test';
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

/** 목록 또는 상세의 버튼을 눌러 선택한 거래의 응답과 실제 저장된 PDF의 이름·내용을 대조한다. */
async function downloadContract(page: Page, button: Locator, path: string, filename: string) {
  // 파일 생성이 빨라도 놓치지 않도록 버튼을 누르기 전에 응답과 다운로드를 함께 기다린다.
  const [response, file] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'GET' && new URL(r.url()).pathname === path),
    page.waitForEvent('download'),
    button.click(),
  ]);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('application/pdf');
  expect(file.suggestedFilename()).toBe(filename);
  expect(await file.failure()).toBeNull();
  // 파일명이 맞아도 오류 페이지를 저장했거나 전송이 끊긴 경우를 구별한다.
  const bytes = Buffer.concat(await (await file.createReadStream()).toArray());
  const pdf = bytes.toString('latin1');
  expect(pdf.startsWith('%PDF-') && pdf.trimEnd().endsWith('%%EOF')).toBe(true);
  return pdf;
}

/** 내 계약에서 해당 거래의 문안을 열고, 서명을 마친 경우에만 목록과 상세에서 내려받을 수 있는지 확인한다. */
export async function openContractDocument(page: Page, path: string, signed: boolean) {
  await page.goto('/contracts');
  // 같은 금액의 거래가 여러 건 있어도 제목 링크의 경로가 일치하는 카드 안에서만 버튼을 찾는다.
  const card = page.getByRole('listitem').filter({ has: page.locator(`a[href="${path}"]`) });
  const open = card.getByRole('link', { name: '계약서 확인', exact: true });
  await expect(open).toHaveAttribute('href', path + '#contract-document');
  const title = await card.getByRole('heading').innerText();
  await expect(open).toHaveAccessibleDescription(title);
  await expectNoHorizontalScroll(page);
  const id = path.slice(path.lastIndexOf('/') + 1);
  const practice = path.startsWith('/contracts/orders/');
  const endpoint = `/api/v1/${practice ? 'practice' : 'contracts'}/${id}/pdf`;
  const filename = `WorkBridge-${practice ? 'practice-' : ''}contract-${id}.pdf`;
  const label = { name: '계약서 PDF 다운로드', exact: true };
  const listButton = card.getByRole('button', label);
  if (signed) {
    await expect(listButton).toHaveAccessibleDescription(title);
    await downloadContract(page, listButton, endpoint, filename);
  } else await expect(listButton).toHaveCount(0);
  await open.click();
  await expect(page).toHaveURL(path + '#contract-document');
  const heading = page.getByRole('heading', { name: /업무 위탁 계약서/ });
  await expect(heading).toHaveAttribute('id', 'contract-document');
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  await expectNoHorizontalScroll(page);
  const detailButton = page.getByRole('button', label);
  if (signed) return downloadContract(page, detailButton, endpoint, filename);
  await expect(detailButton).toHaveCount(0);
  // 주소를 직접 요청해도 미서명 PDF가 내려오지 않아야 한다.
  const result = await page.request.get('http://localhost:4101' + endpoint);
  expect(result.status()).toBe(409);
}
