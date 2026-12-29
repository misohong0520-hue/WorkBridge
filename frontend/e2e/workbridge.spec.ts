/*
 * frontend/e2e는 사용자의 화면 조작과 서버 응답을 Playwright로 함께 검증한다.
 * 새 회원들이 각자 다른 브라우저에서 공고를 통해 만나 거래하는 과정과 모바일에서의 회원 관리를 검사한다.
 */

import { randomUUID } from 'node:crypto';

import { expect, type Page, test } from '@playwright/test';
import pg from 'pg';

import type { WorkItem } from '../src/features/estimates/estimate.api';
import { verifyAdmin, withTestPermissions } from './admin';
import { payContract, verifyCommerce } from './commerce';

/** 매번 새로운 이메일로 가입하고 이후 재로그인 검사에서 쓸 계정 정보를 반환한다. */
async function signUp(page: Page, role: '의뢰인' | '프리랜서') {
  const client = role === '의뢰인';
  await page.goto('/sign-up');
  await page.getByLabel('이름', { exact: true }).fill(client ? '의뢰테스터' : '개발테스터');
  const email = randomUUID() + '@workbridge.test';
  const password = 'LocalTest!' + randomUUID();
  await page.getByLabel('이메일').fill(email);
  await page.getByLabel('비밀번호', { exact: true }).fill(password);
  await page.getByRole('button', { name: '회원가입', exact: true }).click();
  await page.getByRole('button', { name: new RegExp('^' + role) }).click();
  await expect(page).toHaveURL(client ? /\/me\/projects$/ : /\/projects$/);
  await expect(page.getByLabel('내 계정 메뉴')).toBeVisible();
  return { email, password };
}

/** 첫 게시 또는 지원 시 열린 필수 정보 창에서 해당 활동에 필요한 값을 채우고 저장한다. */
async function completeProfile(page: Page, client: boolean) {
  await page.getByRole('button', { name: '프로필 보완하기' }).click();
  const dialog = page.getByRole('dialog', { name: '필수 프로필 작성' });
  await dialog.getByLabel(client ? '의뢰인 소개' : '자기소개').fill('다양한 협업 경험이 있습니다.');
  if (client) {
    await dialog.getByLabel('회사명').fill('개인');
    await dialog.getByLabel('사업 분야').selectOption({ label: '교육' });
  } else {
    await dialog.getByLabel('활동 카테고리').fill('개발');
    await dialog.getByLabel('경력 연수').fill('3');
    await dialog.getByLabel('시간당 단가').fill('50000');
    await dialog.getByLabel('보유 기술').fill('React, Next.js');
  }
  const save = dialog.getByRole('button', { name: '프로필 저장' });
  await save.click();
  await expect(save).toBeDisabled();
  if (!client) {
    await dialog.getByRole('button', { name: '작업 추가' }).click();
    await dialog.getByLabel('작업명').fill('예약 서비스');
    await dialog.getByLabel('작업 링크').fill('https://example.org/work');
    await dialog.getByRole('button', { name: '포트폴리오 등록' }).click();
    await expect(dialog.getByLabel('예약 서비스 공개 설정')).toBeVisible();
  }
  await dialog.getByRole('button', { name: '작성으로 돌아가기' }).click();
  await expect(page.getByRole('button', { name: '프로필 보완하기' })).toHaveCount(0);
}

/** 임시 DB에서 이번 검사로 만든 초안의 제목과 버전이 일치할 때만 견적을 저장한다. */
async function saveTestEstimate(projectId: string, title: string, version: number, work: WorkItem[]) {
  const { tradeDatabaseUrl } = await import('../../backend/tests/trade-database.js');
  const items = work.map((item) => ({
    ...item,
    description: item.name + ' 구현',
    reason: '브라우저 검사용 고정 단가',
    unitPrice: 180_000,
  }));
  const total = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const id = randomUUID();
  const db = new pg.Client({ connectionString: tradeDatabaseUrl('owner') });
  await db.connect();
  try {
    const saved = await db.query(
      `INSERT INTO estimates(id, project_id, project_version, source, items, total)
       SELECT $1, id, version, 'CODEX', $2, $3 FROM projects
       WHERE id=$4 AND title=$5 AND version=$6 AND status='DRAFT'`,
      [id, JSON.stringify(items), total, projectId, title, version],
    );
    expect(saved.rowCount).toBe(1);
    return {
      id,
      projectId,
      projectVersion: version,
      source: 'CODEX',
      items,
      total,
      createdAt: new Date().toISOString(),
      appliedAt: null,
    };
  } finally {
    await db.end();
  }
}

/** 브라우저에서는 Codex를 호출하지 않고 견적 생성 응답을 준비한다. 작업 목록 조회와 예산 반영은 실제 API로 검사한다. */
async function prepareEstimate(client: Page, title: string) {
  // 첫 시도에만 오류를 보내 사용자가 작성한 수량과 예산을 잃지 않고 재시도하는지 확인한다.
  let firstAnalysis = true;
  await client.route('**/api/v1/health', async (route) => {
    const response = await route.fetch();
    const health = await response.json();
    await route.fulfill({
      response,
      json: { ...health, aiProvider: 'codex', aiEnabled: true, estimateEnabled: true },
    });
  });
  await client.route('**/api/v1/projects/*/estimates', async (route) => {
    const request = route.request();
    const projectId = new URL(request.url()).pathname.split('/').at(-2);
    if (!projectId || request.method() !== 'POST') return route.continue();
    if (firstAnalysis) {
      firstAnalysis = false;
      return route.fulfill({
        status: 502,
        json: { code: 'CODEX_INVALID', message: '견적 결과를 확인할 수 없습니다.' },
      });
    }
    const { version, work }: { version: number; work: WorkItem[] } = request.postDataJSON();
    expect(work.length).toBeGreaterThan(0);
    const estimate = await saveTestEstimate(projectId, title, version, work);
    await route.fulfill({ status: 201, json: estimate });
  });
}

/** 수량 수정과 분석 실패 후 재시도, 같은 초안 버전의 견적 비교와 예산 반영을 확인한다. */
async function verifyEstimate(client: Page) {
  const quantity = client.getByLabel('예약 수량');
  await expect(quantity).toHaveValue('50');
  await expect(client.getByLabel('결제 수량')).toHaveCount(0);
  await expect(client.getByLabel('로그인 수량')).toHaveCount(0);
  await quantity.fill('1001');
  const analyze = client.getByRole('button', { name: '예산 분석하기' });
  await expect(analyze).toBeDisabled();
  await quantity.fill('3');
  await analyze.click();
  await expect(client.getByText(/견적 결과를 확인할 수 없습니다/)).toBeVisible();
  await expect(quantity).toHaveValue('3');
  await analyze.click();
  await expect(client.getByText('소계 540,000원')).toBeVisible();
  await quantity.fill('2');
  await analyze.click();
  await expect(client.getByText('현재 예산 320,000원보다 40,000원 높음')).toBeVisible();
  await client.getByRole('button', { name: '이전 견적 보기' }).click();
  await client.getByRole('button', { name: /540,000원/ }).click();
  await expect(client.getByText(/선택한 견적이 이번 분석보다 180,000원 높음/)).toBeVisible();
  await expect(client.getByRole('button', { name: '선택한 견적 반영' })).toBeEnabled();
  const applied = client.waitForResponse('**/api/v1/estimates/*/apply');
  await client.getByRole('button', { name: '초안 예산에 반영' }).click();
  expect(await (await applied).json()).toMatchObject({ budget: 360_000 });
  await expect(client.getByRole('button', { name: '초안 예산에 반영' })).toHaveCount(0);
}

/** 반영 직후 이전 버전은 비교만 가능하다. 휴대폰 폭에서도 두 견적을 가로 스크롤 없이 읽을 수 있어야 한다. */
async function verifyPastEstimates(client: Page) {
  const viewport = client.viewportSize();
  await client.setViewportSize({ width: 390, height: 850 });
  await client.getByRole('button', { name: '이전 견적 보기' }).click();
  await client.getByRole('button', { name: /540,000원/ }).click();
  await expect(client.getByText('이전 버전의 견적은 비교만 할 수 있습니다.')).toBeVisible();
  await expect(client.getByRole('button', { name: '선택한 견적 반영' })).toHaveCount(0);
  await client.getByRole('button', { name: '비교 기준으로 선택' }).click();
  await client.getByRole('button', { name: /360,000원/ }).click();
  await expect(client.getByText('선택한 견적이 비교 기준보다 180,000원 낮음')).toBeVisible();
  expect(await client.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  if (viewport) await client.setViewportSize(viewport);
}

/** 테스트별 고유한 제목을 넣고 기본 정보, 일정과 예산, 기술 입력을 거쳐 모집 공고를 게시한다. */
async function postProject(client: Page, title: string) {
  await prepareEstimate(client, title);
  await client.goto('/projects/new');
  await client.getByLabel('프로젝트 제목').fill(title);
  await client.getByLabel('분야').selectOption({ label: '개발' });
  await client
    .getByLabel('프로젝트 설명')
    .fill('50개 지점에 예약 기능이 필요합니다. 로그인과 결제 기능은 제외합니다.');
  const next = client.getByRole('button', { name: '다음', exact: true });
  await next.click();
  await client.getByLabel('예산 (원)').fill('320000');
  await client.getByLabel('예상 작업 기간').fill('12');
  await client
    .getByLabel('지원 마감일')
    .fill(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  await next.click();
  await client.getByLabel('필요 기술 (선택)').fill('React, Next.js');
  await completeProfile(client, true);
  await expect(client.getByLabel('필요 기술 (선택)')).toHaveValue('React, Next.js');
  await client.getByRole('button', { name: '초안 저장' }).click();
  await expect(client).toHaveURL(/\/edit$/);
  await verifyEstimate(client);
  await verifyPastEstimates(client);
  await client.getByRole('button', { name: '모집 시작' }).click();
  await expect(client.getByRole('heading', { name: title })).toBeVisible();
}

/** 제목으로 새 공고를 찾아 지원서를 제출하고 지원자 화면에서 처리 결과를 확인한다. */
async function apply(freelancer: Page, title: string) {
  await freelancer.getByLabel('프로젝트 검색').fill(title);
  // 검색을 시작하기 전에 목록 요청의 응답을 기다려 이전 결과의 공고를 선택하지 않도록 한다.
  const search = freelancer.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === '/api/v1/projects' &&
      new URL(r.url()).searchParams.get('search') === title,
  );
  await freelancer.getByRole('button', { name: '검색', exact: true }).click();
  expect((await search).ok()).toBe(true);
  const card = freelancer.getByRole('article').filter({ hasText: title });
  await card.getByRole('button', { name: '북마크 추가' }).click();
  await expect(card.getByRole('button', { name: '북마크 해제' })).toBeVisible();
  await card.getByRole('link', { name: title }).click();
  await freelancer.getByRole('button', { name: '지원하기' }).click();
  await freelancer.getByLabel('제안 금액').fill('320000');
  await freelancer
    .getByLabel('제안 내용')
    .fill('React와 Next.js 기반 예약 플랫폼 개발 경험이 있습니다.');
  await completeProfile(freelancer, false);
  await expect(freelancer.getByLabel('제안 금액')).toHaveValue('320000');
  await freelancer.getByRole('button', { name: '지원서 제출' }).click();
  await expect(freelancer).toHaveURL(/\/me\/applications$/);
  await expect(freelancer.getByText(title, { exact: true })).toBeVisible();
}

/** 두 회원을 준비하고 공고 등록부터 지원과 선정까지 실행한 뒤 다른 화면에서 거래를 찾을 제목을 반환한다. */
async function selectApplicant(client: Page, freelancer: Page) {
  const title = '예약 시스템 개발 ' + randomUUID().slice(0, 8);
  await signUp(client, '의뢰인');
  await signUp(freelancer, '프리랜서');
  await postProject(client, title);
  await apply(freelancer, title);
  await client.getByLabel('알림, 읽지 않음 1개').click();
  await client.getByRole('button', { name: /새로운 지원서가 도착했습니다/ }).click();
  await expect(client.getByLabel('알림, 읽지 않음 0개')).toBeVisible();
  await client.getByRole('button', { name: '수락', exact: true }).click();
  await client.getByRole('button', { name: '수락하고 계약하기' }).click();
  await expect(client).toHaveURL(/\/contracts\/[^/]+$/);
  return title;
}
test('서로 다른 세션에서 모집부터 상호 리뷰까지', async ({ browser, baseURL }) => {
  // browser.newPage를 두 번 호출하면 각자 다른 쿠키를 쓴다. 같은 브라우저에서도 두 계정으로 동시에 접속할 수 있다.
  const client = await browser.newPage({ baseURL });
  const freelancer = await browser.newPage({ baseURL });
  const errors: string[] = [];
  // 화면 검사가 끝나더라도 한쪽에서 처리하지 못한 자바스크립트 오류가 있었다면 마지막 검사를 실패시킨다.
  for (const page of [client, freelancer]) page.on('pageerror', (error) => errors.push(error.message));
  try {
    await selectApplicant(client, freelancer);
    await verifyCommerce(client, freelancer, client.url().split('/').pop()!);
    expect(errors).toEqual([]);
  } finally {
    await client.close();
    await freelancer.close();
  }
});

test('모바일에서 프로필과 포트폴리오 공개 범위 변경, 로그아웃과 로그인', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  const { email, password } = await signUp(page, '프리랜서');
  const label = '대표 작업 ' + randomUUID().slice(0, 8);
  await page.goto('/me/profile');
  await page.getByLabel('자기소개').fill(label);
  await page.getByLabel('보유 기술').fill('React, TypeScript');
  await page.getByRole('button', { name: '프로필 저장' }).click();
  await expect(page.getByRole('button', { name: '프로필 저장' })).toBeDisabled();
  await page.getByRole('button', { name: '작업 추가' }).click();
  await page.getByLabel('작업명').fill(label);
  await page.getByLabel('작업 링크').fill('https://example.org/work');
  await page.getByRole('button', { name: '포트폴리오 등록' }).click();
  const toggle = page.getByLabel(label + ' 공개 설정');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('내 계정 메뉴').click();
  await page.getByRole('menuitem', { name: '로그아웃' }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('banner').getByRole('link', { name: '로그인' })).toBeVisible();
  await page.goto('/freelancers');
  await page.getByLabel('검색어').fill(label);
  await page.getByRole('button', { name: '검색', exact: true }).click();
  await page
    .getByRole('link', { name: /개발테스터/ })
    .filter({ hasText: label })
    .first()
    .click();
  await expect(page.getByRole('link', { name: new RegExp(label) })).toHaveAttribute(
    'href',
    'https://example.org/work',
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.goto('/sign-in?next=/me/profile');
  await page.getByLabel('이메일').fill(email);
  await page.getByLabel('비밀번호', { exact: true }).fill(password);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page.getByLabel('자기소개')).toHaveValue(label);
});

test('별도 모의 거래에서 환불과 회원 신고를 처리하고 회수한 담당자 권한을 확인한다', async ({
  browser,
  baseURL,
  page: operator,
}) => {
  const client = await browser.newPage({ baseURL });
  const freelancer = await browser.newPage({ baseURL });
  try {
    const title = await selectApplicant(client, freelancer);
    const id = client.url().split('/').pop()!;
    await payContract(client, freelancer, id);
    const { email } = await signUp(operator, '의뢰인');
    await operator.goto('/admin/settlements');
    await expect(operator.getByText('정산 내역을 조회할 권한이 없습니다')).toBeVisible();
    await withTestPermissions(email, () => verifyAdmin({ client, freelancer, operator, title, id }));
    // 권한을 회수한 상태에서 열려 있던 회원 목록만 다시 조회한다. 검색란과 펼친 내부 이력도 함께 사라져야 한다.
    await operator.getByRole('main').getByRole('button', { name: '새로고침' }).click();
    await expect(operator.getByRole('heading', { name: '접근 권한이 없습니다' })).toBeVisible();
    await expect(operator.getByLabel('회원 검색')).toHaveCount(0);
    await expect(operator.getByRole('article')).toHaveCount(0);
    await operator.goto('/admin/settlements');
    await expect(operator.getByText('정산 내역을 조회할 권한이 없습니다')).toBeVisible();
  } finally {
    await client.close();
    await freelancer.close();
  }
});
