/*
 * frontend/e2e는 사용자의 화면 조작과 서버 응답을 Playwright로 함께 검증한다.
 * 임시 마켓에서 모바일 예산·분야 필터와 포트폴리오를 확인한 뒤 두 회원이 지원부터 후기 알림 확인까지 진행한다.
 */

import { expect, type Page, test } from '@playwright/test';

import type { components } from '../src/generated/api';
import { verifyCommerce } from './commerce';

test.skip(process.env.WORKBRIDGE_MARKET_UI !== '1', '임시 마켓 DB가 준비된 경우에만 실행합니다.');

const projectPath = '/projects/wb-market-project-01';
const projectTitle = '강의실 예약 목록 개발';
const oldLabels = /시연용|테스트 결제|모의 정산|지원 체험|가상 의뢰|작업 예시/;

/** 좁은 화면에서 문서가 표시 영역보다 넓어져 가로 스크롤이 생기지 않는지 확인한다. */
async function checkMobileWidth(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
}

/** 공유 주소의 0원과 공백을 구별하고 모바일에서 분야를 바꿀 때마다 해당 공고만 남는지 검사한다. */
async function checkProjects(page: Page) {
  const results = page.locator('#results');
  await page.goto('/projects?maxBudget=0');
  await expect(results.getByText('조건에 맞는 프로젝트가 없습니다')).toBeVisible();
  await page.goto('/projects?maxBudget=%20%20');
  await expect(results.getByRole('button', { name: '필터', exact: true })).toBeVisible();
  await expect(results.getByRole('heading', { name: /모집 중인 프로젝트\s*2/ })).toBeVisible();
  const links = results.locator('article a[href^="/projects/wb-market-project-"]');
  await expect(links).toHaveCount(2);
  await expect(results.getByText(oldLabels)).toHaveCount(0);
  await checkMobileWidth(page);

  const categories = page.getByRole('navigation', { name: '프로젝트 분야' });
  const paths = { 개발: projectPath, 디자인: '/projects/wb-market-project-02' };
  for (const [name, path] of Object.entries(paths)) {
    await categories.getByRole('button', { name, exact: true }).click();
    await expect(links).toHaveCount(1);
    await expect(links).toHaveAttribute('href', path);
    await expect(results.getByRole('article').getByText(name, { exact: true })).toBeVisible();
    await checkMobileWidth(page);
  }
}

/** 공개 프로필 목록과 검색 결과를 확인하고 대표 작업 링크가 알맞은 새 창을 여는지 검사한다. */
async function checkFreelancers(page: Page) {
  await page.goto('/freelancers');
  const results = page.locator('#freelancer-results');
  const profiles = results.locator('a[href^="/freelancers/wb-market-freelancer-"]');
  await expect(results.getByRole('heading', { name: /프리랜서\s*2/ })).toBeVisible();
  await expect(profiles).toHaveCount(2);
  await expect(profiles.getByText(oldLabels)).toHaveCount(0);
  await checkMobileWidth(page);
  const form = page.getByRole('search', { name: '프리랜서 검색' });
  await form.getByLabel('검색어').fill('한봄');
  await form.getByLabel('보유 기술').fill('postgresql');
  await form.getByRole('button', { name: '검색' }).click();
  await expect(profiles).toHaveCount(1);
  await profiles.click();
  await expect(page.getByRole('heading', { name: '한봄', exact: true })).toBeVisible();
  await expect(page.getByText(oldLabels)).toHaveCount(0);
  await checkMobileWidth(page);
  const work = page.getByRole('link', { name: /예약 대기 명단/ });
  await expect(work).toHaveAttribute('href', '/samples/01');
  // 새 창이 열리기 전에 이벤트를 기다려야 브라우저가 빠르게 이동해도 결과를 놓치지 않는다.
  const popup = page.waitForEvent('popup');
  await work.click();
  const sample = await popup;
  await expect(sample).toHaveURL(/\/samples\/01$/);
  await expect(sample.getByRole('heading', { level: 1, name: '예약 대기 명단' })).toBeVisible();
  await expect(sample.getByText(oldLabels)).toHaveCount(0);
  await checkMobileWidth(sample);
  await sample.close();
}

/** 준비된 첫 번째 회원으로 로그인해 의뢰인은 내 공고로, 지원자는 대상 공고로 이동시킨다. */
async function signIn(page: Page, role: 'client' | 'freelancer', password: string) {
  const next = role === 'client' ? '/me/projects' : projectPath + '?paired=1';
  await page.goto('/sign-in?next=' + encodeURIComponent(next));
  await page.getByLabel('이메일').fill('wb-market-' + role + '-01@workbridge.test');
  await page.getByLabel('비밀번호', { exact: true }).fill(password);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page).toHaveURL(next);
  await expect(page.getByLabel('내 계정 메뉴')).toBeVisible();
}

/** 지원자가 보낸 요청을 의뢰인 화면에서 확인하고 선정한 뒤 이어질 거래 검사에 쓸 계약 ID를 반환한다. */
async function selectApplicant(client: Page, freelancer: Page) {
  await expect(client.getByRole('link', { name: projectTitle })).toBeVisible();
  await expect(freelancer.getByRole('heading', { name: projectTitle })).toBeVisible();
  await freelancer.getByRole('button', { name: '지원하기', exact: true }).click();
  await freelancer.getByLabel('제안 금액').fill('3000000');
  await freelancer.getByLabel('작업 기간 (일)').fill('24');
  await freelancer.getByLabel('제안 내용').fill('수업별 정원과 취소 대기 명단까지 구현하겠습니다.');
  await freelancer.getByRole('button', { name: '지원서 제출' }).click();
  await expect(freelancer).toHaveURL('/me/applications');
  await expect(freelancer.getByRole('link', { name: projectTitle })).toBeVisible();
  await client.getByLabel('알림, 읽지 않음 1개').click();
  await client.getByRole('button', { name: /새로운 지원서가 도착했습니다/ }).click();
  await expect(client.getByRole('link', { name: /한봄/ })).toBeVisible();
  await client.getByRole('button', { name: '수락', exact: true }).click();
  await client.getByRole('button', { name: '수락하고 계약하기' }).click();
  await expect(client).toHaveURL(/\/contracts\/[^/]+$/);
  await expect(client.getByRole('heading', { name: projectTitle })).toBeVisible();
  await expect(client.getByText(oldLabels)).toHaveCount(0);
  return new URL(client.url()).pathname.split('/').pop()!;
}

/** 프로필이 닫혀 있을 때의 목록을 재현한다. 처음 읽을 때와 다시 열 때 모두 서버의 최신 주소를 따라가야 한다. */
async function checkReviewLink(page: Page, contractId: string) {
  // 저장된 후기와 읽음 응답은 임시 서버의 실제 값을 쓴다. 목록에 남은 이전 계약 주소만 바꿔 둔다.
  await page.route('**/api/v1/notifications', async (route) => {
    const response = await route.fetch();
    const inbox: components['schemas']['NotificationPage'] = await response.json();
    const notice = inbox.items.find(({ type }) => type === 'REVIEW_CREATED');
    if (notice) notice.link = '/contracts/' + contractId;
    await route.fulfill({ response, json: inbox });
  });
  for (const state of ['읽지 않음', '읽음']) {
    await page.goto('/notifications');
    await page.getByRole('button', { name: new RegExp(state + '.*새로운 리뷰') }).click();
    await expect(page).toHaveURL('/freelancers/wb-market-freelancer-01#reviews');
    await expect(page.locator('#reviews')).toContainText('합의한 일정에 맞춰 작업해 주셨어요.');
  }
}

test('모바일 목록과 포트폴리오를 확인하고 01번 공고를 지원부터 상호 후기까지 진행한다', async ({
  page,
  browser,
  baseURL,
}) => {
  const password = process.env.WORKBRIDGE_MARKET_TEST_PASSWORD;
  if (!password || baseURL !== 'http://localhost:3101')
    throw Error('로컬 시연 테스트 주소와 임시 비밀번호를 확인하세요.');
  await page.setViewportSize({ width: 390, height: 844 });
  await test.step('모바일 공고 목록과 분야 필터', () => checkProjects(page));
  await test.step('프리랜서 검색과 공개 작업', () => checkFreelancers(page));
  // 페이지마다 별도 로그인 공간을 만들어 두 사용자의 쿠키가 섞이지 않게 한다.
  const client = await browser.newPage({ baseURL });
  const freelancer = await browser.newPage({ baseURL });
  try {
    await signIn(client, 'client', password);
    await signIn(freelancer, 'freelancer', password);
    const id = await test.step('지원 알림과 1명 선정', () => selectApplicant(client, freelancer));
    await page.goto('/projects');
    await expect(page.getByRole('heading', { name: /모집 중인 프로젝트\s*1/ })).toBeVisible();
    await expect(page.locator('#results').getByRole('link', { name: projectTitle })).toHaveCount(0);
    await test.step('계약, 모의 결제, 납품, 정산과 상호 후기', () =>
      verifyCommerce(client, freelancer, id));
    await test.step('후기 알림의 최신 이동 주소 확인', () => checkReviewLink(freelancer, id));
  } finally {
    await client.close();
    await freelancer.close();
  }
});
