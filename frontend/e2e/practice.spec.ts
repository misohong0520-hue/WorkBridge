/*
 * frontend/e2e는 사용자의 화면 조작과 서버 응답을 Playwright로 함께 검증한다.
 * 의뢰인으로 시작한 회원의 추천 공고 지원과 직접 의뢰, 카드 결제가 실패했을 때의 안내를 확인한다.
 */

import { randomUUID } from 'node:crypto';

import { expect, type Page, test } from '@playwright/test';

test.skip(
  process.env.WORKBRIDGE_MARKET_UI !== '1' || !process.env.WORKBRIDGE_TRADE_DIR,
  '임시 시연 DB만 사용합니다.',
);

const projectPath = '/projects/wb-market-project-02';

/** 개인 거래와 결제 안내를 검사할 때마다 브라우저에 새 회원을 등록한다. */
async function signup(page: Page) {
  await page.goto('/sign-up');
  await page.getByLabel('이름', { exact: true }).fill('시험회원');
  await page.getByLabel('이메일').fill(randomUUID() + '@workbridge.test');
  await page.getByLabel('비밀번호', { exact: true }).fill('Session!' + randomUUID());
  await page.getByRole('button', { name: '회원가입', exact: true }).click();
  await page.getByRole('button', { name: /^의뢰인/ }).click();
  await expect(page).toHaveURL('/me/projects');
}

/** 맞춤 추천에서 관심 공고를 저장하고 내 북마크에서 같은 공고의 상세 화면을 연다. */
async function openRecommendedProject(page: Page) {
  await page.goto('/me/recommendations');
  const link = page.locator('a[href="' + projectPath + '"]');
  const card = page.getByRole('article').filter({ has: link });
  await card.getByRole('button', { name: '북마크 추가' }).click();
  await expect(card.getByRole('button', { name: '북마크 해제' })).toBeVisible();
  await page.goto('/me/bookmarks');
  await link.click();
  await expect(page).toHaveURL(projectPath);
}

/** 진입 경로를 선택해 거래를 시작하고 다시 열어 결제, 검수와 후기까지 진행한다. */
async function practice(page: Page, apply: boolean) {
  /** 버튼 이름이 정확히 일치하는 항목만 눌러 유사한 거래 동작을 혼동하지 않게 한다. */
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
  const route = apply ? projectPath : '/freelancers/wb-market-freelancer-02';
  if (apply) await openRecommendedProject(page);
  else await page.goto(route);
  await expect(
    page.getByRole('button', { name: apply ? '지원하기' : '직접 의뢰하기', exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/계정으로만 지원|시연|체험|활동 추가하기|실제 청구|테스트/)).toHaveCount(
    0,
  );
  await click(apply ? '지원하기' : '직접 의뢰하기');
  const amount = page.getByLabel('제안 금액 (원)');
  expect(Number(await amount.inputValue())).toBeGreaterThan(1000);
  await amount.fill('1000');
  await click(apply ? '지원서 제출' : '의뢰 보내기');
  await expect(page).toHaveURL(/\/contracts\/orders\/[^/]+$/);
  const url = page.url();
  await page.getByLabel('서명자 이름').fill('시험회원');
  await page.getByRole('checkbox', { name: /전자서명에 동의/ }).check();
  await click('계약서 서명');
  await expect(page.getByRole('button', { name: '결제 요청' })).toBeEnabled();
  await expect(page.getByText(/실제 청구|가상 거래|체험|테스트|시연|모의/)).toHaveCount(0);
  // 서명 직후 계약 화면을 떠났다가 원래 공고나 프로필에서 다시 들어가도 같은 계약 주소로 이어져야 한다.
  await page.goto(route);
  await page.getByRole('link', { name: '내 계약 보기' }).click();
  await expect(page).toHaveURL(url);
  await click('결제 요청');
  // 지원자는 작업을 납품하고 직접 의뢰한 회원은 납품을 검수한다. 각 거래에서 상대방 단계는 자동으로 진행된다.
  if (apply) {
    await page.getByLabel('납품 내용').fill('작업 내용과 인수인계 문서를 첨부했습니다.');
    await click('납품하기');
  } else {
    await click('검수 승인하기');
  }
  await expect(page.getByRole('heading', { name: '정산 완료' })).toBeVisible();
  await expect(page.getByText('900원', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: '5점' }).check();
  await page.getByLabel('후기 내용').fill('구체적인 설명 덕분에 일정에 맞게 진행했습니다.');
  await click('후기 등록하기');
  await expect(page.getByRole('heading', { name: '상호 후기' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: '상호 후기' })).toBeVisible();
  await expect(page.getByText(/시연|테스트|모의|체험/)).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
}

test('일반 계정 한 개로 지원과 직접 의뢰를 각각 재개하고 모의 결제, 정산, 상호 후기를 마친다', async ({
  page,
  baseURL,
}) => {
  expect(baseURL).toBe('http://localhost:3101');
  await page.setViewportSize({ width: 390, height: 844 });
  await signup(page);
  await practice(page, true);
  // 지원을 마친 공고는 추천에서 빠지더라도 직접 저장한 북마크에는 남아야 한다.
  const project = page.locator('a[href="' + projectPath + '"]');
  await page.goto('/me/recommendations');
  const empty = page.getByText('추천할 프로젝트가 없습니다');
  await expect(page.getByRole('article').or(empty).first()).toBeVisible();
  await expect(project).toHaveCount(0);
  await page.goto('/me/bookmarks');
  await expect(project).toBeVisible();
  await practice(page, false);
  for (const url of ['/me/applications', '/invitations', '/me/payments', '/me/earnings']) {
    await page.goto(url);
    await expect(page.locator('a[href^="/contracts/orders/"]')).toHaveCount(1);
    await expect(page.getByText(/아직 지원한|아직 주고받은|조건에 맞는 거래가 없습니다/)).toHaveCount(0);
    if (url === '/me/earnings') await expect(page.getByText(/순지급액 900원/)).toBeVisible();
  }
  await page.goto('/contracts');
  const items = page.locator('a[href^="/contracts/orders/"]');
  await expect(items).toHaveCount(2);
  await expect(page.getByText('아직 계약이 없습니다')).toHaveCount(0);
  await items.first().click();
  await expect(page.getByRole('heading', { name: '상호 후기' })).toBeVisible();
});

test('카드 복귀와 승인 재확인에서 실패가 확정되면 이유를 보여 주고 다시 결제할 수 있다', async ({
  page,
}) => {
  await signup(page);
  const id = 'practice-payment';
  const api = '**/api/v1/practice/' + id;
  const path = '/contracts/orders/' + id;
  const message = '카드 결제가 완료되지 않았습니다. 다시 시도해 주세요.';
  const declined = { status: 409, json: { code: 'PAYMENT_DECLINED', message } };
  // 외부 결제창을 열지 않고 복귀 정보에 대한 서버 거절만 재현한다.
  await page.route(api + '/confirm', (route) => route.fulfill(declined));
  await page.goto(path + '/success?orderId=first_order&paymentKey=local_test&amount=1000');
  await expect(page.getByRole('alert').filter({ hasText: message })).toBeVisible();

  // 다시 결제를 시도한 뒤 결과 확인 중인 거래를 연다. 재확인에서 실패가 확정되면 새 버전이 조회된다.
  let pending = true;
  await page.route(api, (route) =>
    route.fulfill({
      json: {
        id,
        kind: 'APPLY',
        title: '수강 신청 화면',
        counterpart: '김하늘',
        scope: '신청 화면 제작',
        amount: 1000,
        duration: 1,
        signer: '시험회원',
        status: 'SIGNED',
        version: pending ? 1 : 2,
        paymentPending: pending,
        provider: null,
      },
    }),
  );
  await page.route(api + '/reconcile', (route) => {
    pending = false;
    return route.fulfill(declined);
  });
  await page.goto(path);
  const pay = page.getByRole('button', { name: '결제 요청', exact: true });
  const lookup = page.getByRole('button', { name: '승인 결과 다시 확인' });
  await expect(lookup).toBeEnabled();
  await expect(pay).toHaveCount(0);
  await lookup.click();
  await expect(pay).toBeEnabled();
  await expect(page.getByText(message, { exact: true })).toBeVisible();
});
