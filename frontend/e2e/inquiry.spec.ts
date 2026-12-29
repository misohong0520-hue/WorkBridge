/*
 * frontend/e2e는 서로 독립된 브라우저에서 실제 사용자의 조작과 서버 응답을 함께 검사한다.
 * 이 파일은 계약 전 세 진입점의 대화 연결과 메시지함의 안 읽은 수, 선정 후 계약 대화를 확인한다.
 */

import { randomUUID } from 'node:crypto';

import { expect, type Page, test } from '@playwright/test';

import { acceptApplicant } from './helpers/browser';
import { postTrade, publishTradeProject, registerTradeMembers, tradeWeb } from './helpers/trade-setup';

/** 알림함 숫자와 섞이지 않도록 상단 메시지함 링크의 읽지 않은 건수만 확인한다. */
async function inbox(page: Page, unread: number) {
  const link = page.getByRole('link', { name: `메시지함, 안 읽은 메시지 ${unread}개`, exact: true });
  await expect(link).toBeVisible({ timeout: 10000 });
  return link;
}

/** 헤더의 숫자를 확인한 후 메시지함으로 이동한다. 문의가 중복으로 생겼다면 목록 개수가 달라진다. */
async function openInbox(page: Page, unread: number) {
  const link = await inbox(page, unread);
  await link.click();
  await expect(page).toHaveURL('/messages');
  await expect(page.getByRole('heading', { name: '메시지함', exact: true })).toBeVisible();
  await expect(page.locator('a[href^="/messages/"]')).toHaveCount(2);
}

/** 세 출발 화면에서 같은 이름의 버튼을 누르고 실제로 열린 대화 주소를 비교할 수 있게 돌려준다. */
async function startInquiry(page: Page) {
  await page.getByRole('button', { name: '채팅하기', exact: true }).click();
  await expect(page).toHaveURL(/\/messages\/[^/]+$/);
  await expect(page.getByLabel('메시지', { exact: true })).toBeVisible();
  return new URL(page.url()).pathname;
}

/** 발신자가 전송한 문장이 말풍선으로 나타난 뒤 다음 동작을 진행한다. */
async function send(page: Page, text: string) {
  await page.getByLabel('메시지', { exact: true }).fill(text);
  await page.getByRole('button', { name: '메시지 보내기' }).click();
  await expect(page.getByText(text, { exact: true })).toBeVisible();
}

/** 모바일에서 대화 끝까지 본 뒤 해당 대화의 새 메시지만 읽음 처리되는지 검사한다. */
async function read(page: Page, text: string, remaining: number) {
  await page.bringToFront();
  // 메시지함의 마지막 문장과 말풍선이 같아도 대화 화면으로 이동한 뒤에만 확인한다.
  await expect(page.getByLabel('메시지', { exact: true })).toBeVisible();
  const message = page.getByText(text, { exact: true });
  await expect(message).toBeVisible();
  await message.scrollIntoViewIfNeeded();
  await page.getByLabel('메시지', { exact: true }).scrollIntoViewIfNeeded();
  await inbox(page, remaining);
}

test('공고 문의와 지원자 대화를 이어가고 프로필 문의와 계약 대화의 읽음 상태를 구분한다', async ({
  page: client,
  browser,
  baseURL,
}) => {
  expect(baseURL).toBe(tradeWeb);
  const worker = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 } });
  try {
    const workerId = await registerTradeMembers(client, worker, {
      clientName: '문의의뢰인',
      workerName: '문의지원자',
      bio: '예약 서비스 제작',
    });
    // 문의 후 실제 지원까지 이어지는 이 검사에서는 지원자의 작업물도 등록한다.
    await postTrade(worker, 'v1/me/portfolio', {
      title: '강의 목록',
      url: 'https://example.org/classes',
    });
    const { id } = await publishTradeProject(
      client,
      '강의실 예약 문의 ' + randomUUID().slice(0, 8),
      '날짜별 예약 목록을 개발해 주세요.',
    );
    const project = '/projects/' + id;
    await client.goto(project);
    await expect(client.getByRole('link', { name: /지원자 관리/ })).toBeVisible();
    await expect(client.getByRole('button', { name: '채팅하기' })).toHaveCount(0);
    await inbox(client, 0);

    // 지원하기 전에 공고에서 문의하면 새로고침 없이 의뢰인의 상단 숫자가 바뀐다.
    await worker.goto(project);
    const projectRoom = await startInquiry(worker);
    const question = '예약 목록에 필터도 필요한가요?';
    await send(worker, question);
    await inbox(client, 1);
    await worker.goto(project);
    await worker.getByRole('button', { name: '지원하기', exact: true }).click();
    await worker.getByLabel('제안 내용').fill('예약 목록 개발을 제안합니다.');
    await worker.getByRole('button', { name: '지원서 제출' }).click();
    await expect(worker).toHaveURL('/me/applications');
    await inbox(worker, 0);

    // 지원자 목록에서는 새 대화를 만들지 않고 이전 문의와 같은 주소에서 답한다.
    await client.getByRole('link', { name: /지원자 관리/ }).click();
    await expect(client).toHaveURL(project + '/applicants');
    const profile = '/freelancers/' + workerId;
    await expect(client.getByRole('link', { name: /문의지원자/ })).toHaveAttribute('href', profile);
    expect(await startInquiry(client)).toBe(projectRoom);
    await read(client, question, 0);
    const reply = '네, 날짜 필터가 필요합니다.';
    await send(client, reply);
    await inbox(worker, 1);

    // 같은 두 사람이더라도 프로필 문의는 특정 공고에 속하지 않는 별도 대화다.
    await client.goto(profile);
    const profileRoom = await startInquiry(client);
    expect(profileRoom).not.toBe(projectRoom);
    const direct = '다른 작업도 맡으실 수 있을까요?';
    await send(client, direct);
    await openInbox(worker, 2);
    await worker.locator(`a[href="${projectRoom}"]`).click();
    await read(worker, reply, 1);
    await openInbox(worker, 1);
    await worker.locator(`a[href="${profileRoom}"]`).click();
    await read(worker, direct, 0);
    await worker.reload();
    await read(worker, direct, 0);

    // 선정 후에는 계약 대화도 같은 메시지함에 표시되고 기존 두 문의와 구별된다.
    await client.goto(project + '/applicants');
    const contractId = await acceptApplicant(client);
    const contract = '/contracts/' + contractId;
    const terms = '계약 조건을 함께 확인해 주세요.';
    await send(client, terms);
    await openInbox(worker, 1);
    await worker.locator(`a[href="${contract}#chat"]`).click();
    await read(worker, terms, 0);
  } finally {
    await worker.close();
  }
});
