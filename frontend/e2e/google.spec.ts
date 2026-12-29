/*
 * frontend/e2e는 사용자의 화면 조작과 서버 응답을 Playwright로 함께 검증한다.
 * Google 인증을 중단한 회원이 이전에 선택한 가입 또는 로그인 화면에서 계속 진행할 수 있는지 확인한다.
 */

import { expect, type Page, test } from '@playwright/test';

/** 외부 인증창으로 이동하는 요청을 가로채 취소 후 지정한 내부 화면으로 돌아오는 흐름을 재현한다. */
async function mockGoogleCancel(page: Page, returnPath: '/sign-in' | '/sign-up') {
  await page.route('**/api/v1/health', (route) =>
    route.fulfill({ json: { status: 'ok', googleEnabled: true } }),
  );
  await page.route('**/api/auth/sign-in/social', async (route) => {
    const payload = route.request().postDataJSON();
    expect(payload.provider).toBe('google');
    // 로그인 성공과 취소는 돌아갈 화면이 다르다. 두 주소 모두 현재 사이트에 속하고 원래 목적지(next)를 기억해야 한다.
    const success = new URL(payload.callbackURL);
    const failure = new URL(payload.errorCallbackURL);
    expect(success.origin).toBe(new URL(page.url()).origin);
    expect(failure.origin).toBe(success.origin);
    expect(success.pathname).toBe('/onboarding');
    expect(failure.pathname).toBe(returnPath);
    for (const url of [success, failure]) expect(url.searchParams.get('next')).toBe('/me/projects');
    // 외부에서 임의의 문구를 보내도 화면에 그대로 노출되지 않는지 확인하려고 오류 설명까지 만들어 보낸다.
    failure.searchParams.set('error', 'access_denied');
    failure.searchParams.set('error_description', 'untrusted-raw-message');
    await route.fulfill({ json: { url: failure.toString(), redirect: true } });
  });
}

test('Google 취소 후 원래 경로를 유지하고 인증 오류 원문을 표시하지 않는다', async ({ page }) => {
  await mockGoogleCancel(page, '/sign-in');
  await page.goto('/sign-in?next=%2Fme%2Fprojects');
  await page.getByRole('button', { name: 'Google로 계속하기' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Google 로그인이 취소되었습니다' }),
  ).toBeVisible();
  await expect(page.getByText('untrusted-raw-message')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Google로 계속하기' })).toBeEnabled();
  await expect(page.getByRole('link', { name: '회원가입', exact: true }).last()).toHaveAttribute(
    'href',
    '/sign-up?next=%2Fme%2Fprojects',
  );
});

test('Google 가입을 취소하면 회원가입 화면에서 이메일로 계속할 수 있다', async ({ page }) => {
  await mockGoogleCancel(page, '/sign-up');
  await page.goto('/sign-up?next=%2Fme%2Fprojects');
  const google = page.getByRole('button', { name: 'Google로 가입하기', exact: true });
  await expect(google).toBeInViewport();
  await google.click();
  await expect(page.getByRole('alert').filter({ hasText: /취소되었습니다/ })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/sign-up');
  expect(new URL(page.url()).searchParams.get('next')).toBe('/me/projects');
  await expect(page.getByText('untrusted-raw-message')).toHaveCount(0);
  await expect(google).toBeEnabled();
  await expect(page.getByLabel('이메일', { exact: true })).toBeEditable();
  await expect(page.getByRole('button', { name: '회원가입', exact: true })).toBeEnabled();
});

test('Google 연결을 못해도 가입 버튼과 이메일 양식은 남고 다시 시도할 수 있다', async ({ page }) => {
  await mockGoogleCancel(page, '/sign-up');
  let available = false;
  await page.route('**/api/v1/health', (route) =>
    available ? route.fallback() : route.fulfill({ json: { status: 'ok', googleEnabled: false } }),
  );
  await page.goto('/sign-up?next=%2Fme%2Fprojects');
  const google = page.getByRole('button', { name: 'Google로 가입하기' });
  await expect(google).toBeInViewport();
  await google.click();
  await expect(page.getByRole('alert').filter({ hasText: /Google에 연결할 수 없어요/ })).toBeVisible();
  await expect(page.getByLabel('이메일', { exact: true })).toBeEditable();
  available = true;
  await google.click();
  await expect(page.getByRole('alert').filter({ hasText: /취소되었습니다/ })).toBeVisible();
});
