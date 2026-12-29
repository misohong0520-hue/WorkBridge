/*
 * frontend/e2e는 사용자의 화면 조작과 서버 응답을 Playwright로 함께 검증한다.
 * 브라우저에서 첨부 요청을 가로채 전송한 파일의 내용과 업로드 가능 여부에 따른 화면을 검사한다.
 */

import { expect, type Page, type Route, test } from '@playwright/test';

import type { PortfolioItem } from '../src/features/profile/profile.types';

const title = '예약 화면 설계';
const pdf = {
  name: 'portfolio.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.7\n%%EOF'),
};
const work: PortfolioItem = {
  id: 'work-1',
  title,
  url: null,
  contentType: pdf.mimeType,
  isPublic: false,
};

/** 가로챈 멀티파트 요청에서 폼 필드와 첨부 파일을 다시 읽어 사용자가 선택한 값과 대조한다. */
async function formData(route: Route) {
  const request = route.request();
  const contentType = await request.headerValue('content-type');
  const bytes = request.postDataBuffer();
  if (!bytes || !contentType?.startsWith('multipart/form-data')) throw Error('첨부 형식 오류');
  // 파일과 텍스트를 구분하는 경계 표시가 원래 Content-Type에 있다. 그 값을 보존해 요청 본문을 폼으로 복원한다.
  return new Response(Uint8Array.from(bytes), { headers: { 'content-type': contentType } }).formData();
}

/** 저장소 사용 가능 여부와 회원 응답을 설정해 외부 저장소에 접근하지 않고 프로필 화면을 연다. */
async function openProfile(page: Page, uploadEnabled = true) {
  const portfolio: PortfolioItem[] = [];
  const freelancer = {
    id: 'test-freelancer',
    name: '포트폴리오 테스터',
    email: 'portfolio@example.com',
    permissions: [],
    missingFields: [],
    image: null,
    profile: {
      companyName: null,
      industry: null,
      website: null,
      category: null,
      yearsExperience: null,
      hourlyRate: null,
      role: 'FREELANCER',
      skills: [],
      career: '',
      bio: '',
      portfolio,
    },
  };
  await page.route('**/api/v1/me', (route) => route.fulfill({ json: freelancer }));
  await page.route('**/api/v1/notifications*', (route) =>
    route.fulfill({ json: { items: [], unreadCount: 0, nextCursor: null } }),
  );
  await page.route('**/api/v1/health', (route) =>
    route.fulfill({ json: { status: 'ok', s3Enabled: uploadEnabled, uploadEnabled } }),
  );
  await page.goto('/me/profile');
  await page.getByRole('button', { name: '작업 추가' }).click();
  await page.getByLabel('작업명').fill(title);
  return portfolio;
}

test('파일을 비공개로 등록한 뒤 다운로드하고 공개 범위를 바꾼다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  const portfolio = await openProfile(page);
  const submitted: FormData[] = [];
  // 응답을 기다리는 화면과 요청 내용을 검사하는 테스트 양쪽에서 쓸 수 있도록 제출한 폼과 저장 결과를 따로 보관한다.
  await page.route('**/api/v1/me/portfolio', async (route) => {
    submitted.push(await formData(route));
    portfolio.push({ ...work });
    await route.fulfill({ status: 201, json: work });
  });
  await page.route('**/api/v1/me/portfolio/work-1', (route) => {
    const request = route.request();
    expect(request.method()).toBe('PATCH');
    portfolio[0].isPublic = request.postDataJSON().isPublic;
    return route.fulfill({ json: portfolio[0] });
  });
  await page.getByRole('radio', { name: '파일' }).check();
  await expect(page.getByRole('checkbox', { name: /파일을 다운로드/ })).not.toBeChecked();
  const picker = page.getByLabel('작업 파일');
  await picker.setInputFiles({ ...pdf, buffer: Buffer.alloc(0) });
  await expect(page.getByText(/빈 파일은 등록할 수 없어요/)).toBeVisible();
  await picker.setInputFiles(pdf);
  await page.getByRole('button', { name: '포트폴리오 등록' }).click();
  const toggle = page.getByLabel(title + ' 공개 설정');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  expect(submitted).toHaveLength(1);
  expect(submitted[0].get('title')).toBe(title);
  expect(submitted[0].get('isPublic')).toBe('false');
  expect(submitted[0].has('url')).toBe(false);
  const attachment = submitted[0].get('file');
  if (!(attachment instanceof File)) throw Error('전송된 파일이 없습니다.');
  expect(attachment.type).toBe(pdf.mimeType);
  expect(await attachment.text()).toBe(pdf.buffer.toString());

  // 브라우저에서 매번 WorkBridge의 파일 권한 검사 경로를 거치는지 확인한다.
  const link = page.getByRole('link', { name: /예약 화면 설계.*다운로드/ });
  await expect(link).toHaveAttribute('href', /\/api\/v1\/portfolio\/work-1\/file$/);
  await page.context().route('**/api/v1/portfolio/work-1/file', (route) =>
    route.fulfill({
      contentType: pdf.mimeType,
      headers: { 'Content-Disposition': 'attachment; filename=portfolio.pdf' },
      body: pdf.buffer,
    }),
  );
  const downloading = page.context().waitForEvent('download', { timeout: 12000 });
  await link.click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe(pdf.name);
  expect(await download.failure()).toBeNull();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('저장소가 꺼져 있어도 HTTPS 링크를 등록할 수 있다', async ({ page }) => {
  const portfolio = await openProfile(page, false);
  const url = 'https://example.org/portfolio';
  await page.route('**/api/v1/me/portfolio', async (route) => {
    const body = await formData(route);
    expect(Object.fromEntries(body)).toEqual({ title, url, isPublic: 'false' });
    portfolio.push({ ...work, url, contentType: null });
    await route.fulfill({ status: 201, json: portfolio[0] });
  });
  await expect(page.getByText(/지금은 파일을 첨부할 수 없어요/)).toBeVisible();
  await expect(page.getByRole('radio', { name: '파일' })).toBeDisabled();
  await page.getByLabel('작업 링크').fill(url);
  await page.getByRole('button', { name: '포트폴리오 등록' }).click();
  await expect(page.getByRole('link', { name: /예약 화면 설계.*링크 열기/ })).toHaveAttribute(
    'href',
    url,
  );
});

test('파일 저장 실패 시 기술 오류를 숨기고 작업명과 파일을 유지한다', async ({ page }) => {
  await openProfile(page);
  await page.route('**/api/v1/me/portfolio', (route) =>
    route.fulfill({ status: 503, json: { message: 'raw-storage-error' } }),
  );
  await page.getByRole('radio', { name: '파일' }).check();
  await page.getByLabel('작업 파일').setInputFiles(pdf);
  await page.getByRole('button', { name: '포트폴리오 등록' }).click();
  await expect(page.getByText(/파일을 업로드하지 못했어요/)).toBeVisible();
  await expect(page.getByText('raw-storage-error')).toHaveCount(0);
  await expect(page.getByLabel('작업명')).toHaveValue(title);
  await expect(page.getByLabel('작업 파일')).toHaveValue(/portfolio\.pdf$/);
  await page.getByRole('radio', { name: '링크' }).check();
  await expect(page.getByText(/파일을 업로드하지 못했어요/)).toHaveCount(0);
  await expect(page.getByLabel('작업 링크')).toBeVisible();
});
