/*
 * frontend/e2e는 브라우저로 화면과 서버가 주고받는 결과를 확인한다.
 * 도전 10의 운영 통계에서 권한 변경, 이번 달 자동 조회와 직전 기간 비교를 임시 서버로 검사한다.
 */

import { randomUUID } from 'node:crypto';

import { expect, type Page, test } from '@playwright/test';

import { withTestPermissions } from './admin';

test.skip(
  !process.env.WORKBRIDGE_TRADE_DIR || process.env.WORKBRIDGE_MARKET_UI === '1',
  '임시 거래 테스트 DB만 사용합니다.',
);

/** 새로고침이나 조회 버튼을 누르기 전에 응답을 기다려 사전 확인 요청을 제외한 실제 통계 결과를 얻는다. */
async function loadReport(page: Page, trigger: () => Promise<unknown>) {
  const [report] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === '/api/v1/admin/metrics',
    ),
    trigger(),
  ]);
  expect(report.status()).toBe(200);
  await expect(page.getByRole('heading', { name: '결제와 정산' })).toBeVisible();
  return report;
}

/** 날짜를 고정해서 보내지 않는지 확인하고 서버가 정한 한국 날짜와 화면의 입력값을 대조한다. */
async function verifyAutomaticPeriod(page: Page, trigger: () => Promise<unknown>) {
  const report = await loadReport(page, trigger);
  const query = new URL(report.url()).searchParams;
  for (const key of ['from', 'to', 'compare']) expect(query.has(key)).toBe(false);
  const { from, to, previous } = await report.json();
  expect(previous).toBeUndefined();
  await expect(page.getByLabel('시작일')).toHaveValue(from);
  await expect(page.getByLabel('종료일')).toHaveValue(to);
}

/** 서버 날짜가 바뀌는 상황을 재현한다. 첫 응답만 과거 기간으로 바꾸고 다음 조회는 실제 임시 서버의 이번 달을 받는다. */
async function verifyMonthChange(page: Page) {
  await page.route(
    '**/api/v1/admin/metrics?*',
    async (route) => {
      // 브라우저가 보낸 조건은 유지하고 임시 서버에서 과거 한 달의 결과를 가져온다.
      const url = new URL(route.request().url());
      url.searchParams.set('from', '2024-02-01');
      url.searchParams.set('to', '2024-02-29');
      const response = await route.fetch({ url: url.href });
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  await verifyAutomaticPeriod(page, () => page.reload());
  await expect(page.getByLabel('종료일')).toHaveValue('2024-02-29');
  await verifyAutomaticPeriod(page, () =>
    page.getByRole('button', { name: '조회', exact: true }).click(),
  );
  await expect(page.getByLabel('종료일')).not.toHaveValue('2024-02-29');
}

/** 윤년 3월의 첫 이틀을 조회하고 2월 말 이틀과 비교한 조건이 새로고침 뒤에도 유지되는지 확인한다. */
async function verifyComparison(page: Page) {
  const filters = {
    from: '2024-03-01',
    to: '2024-03-02',
    scope: 'SEED',
    status: 'COMPLETED',
    compare: 'previous',
  };
  const compare = page.getByRole('checkbox', { name: '직전 기간과 비교' });
  const submit = page.getByRole('button', { name: '조회', exact: true });
  await page.getByLabel('시작일').fill(filters.from);
  await page.getByLabel('종료일').fill('2024-02-29');
  await expect(page.getByText('종료일은 시작일과 같거나 이후여야 합니다.')).toBeVisible();
  await expect(submit).toBeDisabled();
  await page.getByLabel('종료일').fill(filters.to);
  await page.getByLabel('데이터 구분').selectOption(filters.scope);
  await page.getByLabel('현재 거래 상태').selectOption(filters.status);
  await compare.check();
  const report = await loadReport(page, () => submit.click());
  expect(Object.fromEntries(new URL(report.url()).searchParams)).toMatchObject(filters);
  const previous = '2024-02-28 ~ 2024-02-29';
  await expect(page.getByRole('main')).toContainText(previous);
  await expect(page.getByText('직전 0명 (변동 없음)')).toBeVisible();
  // 주소가 바뀌어야 새로고침 뒤에도 브라우저가 같은 조회 조건으로 요청한다.
  await expect(page).toHaveURL((url) =>
    Object.entries(filters).every(([name, value]) => url.searchParams.get(name) === value),
  );
  await page.setViewportSize({ width: 360, height: 800 });
  const restored = await loadReport(page, () => page.reload());
  expect(Object.fromEntries(new URL(restored.url()).searchParams)).toMatchObject(filters);
  await expect(page.getByRole('main')).toContainText(previous);
  await expect(compare).toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );

  await page.getByRole('button', { name: '이번 달' }).click();
  await compare.uncheck();
  await verifyAutomaticPeriod(page, () => submit.click());
  await expect(page.getByRole('main')).not.toContainText(previous);
}

// 새 회원에게 잠시 관리 권한을 부여하고 회수한 뒤 같은 로그인 세션으로 통계가 다시 차단되는지 확인한다.
test('도전 10 · 운영 통계 권한과 이번 달 자동 조회, 모바일 직전 기간 비교', async ({ page }) => {
  const email = randomUUID() + '@workbridge.test';
  const signup = await page.request.post('http://localhost:4101/api/auth/sign-up/email', {
    headers: { Origin: 'http://localhost:3101' },
    data: { name: '통계 담당자', email, password: randomUUID() },
  });
  await expect(signup).toBeOK();
  const denied = page.getByRole('heading', { name: '통계를 조회할 권한이 없습니다' });
  await page.goto('/admin');
  await expect(denied).toBeVisible();
  await withTestPermissions(email, async () => {
    await verifyMonthChange(page);
    await verifyComparison(page);
  });
  // 열어 둔 화면에서 권한이 사라지면 다음 조회부터 기존 집계도 숨겨야 한다.
  const deniedRequest = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/v1/admin/metrics' && response.status() === 403,
  );
  await page.getByRole('button', { name: '조회', exact: true }).click();
  await deniedRequest;
  await expect(page.getByRole('main').getByRole('alert')).toContainText('관리 권한이 없습니다');
  await expect(page.getByRole('heading', { name: '결제와 정산' })).toHaveCount(0);
  await page.reload();
  await expect(denied).toBeVisible();
  await expect(page.getByRole('heading', { name: '결제와 정산' })).toHaveCount(0);
});
