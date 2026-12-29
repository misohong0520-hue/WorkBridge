/*
 * frontend/e2e는 사용자의 화면 조작과 서버 응답을 Playwright로 함께 검증한다.
 * 가입 시 첫 활동과 관계없이 같은 회원이 공고 등록과 프리랜서 활동을 이어갈 수 있는지 검사한다.
 */

import { randomUUID } from 'node:crypto';

import { expect, type Page, test } from '@playwright/test';

test.skip(
  !process.env.WORKBRIDGE_TRADE_DIR || process.env.WORKBRIDGE_MARKET_UI === '1',
  '임시 거래 테스트 DB만 사용합니다.',
);

/** 선택한 첫 활동으로 새 회원을 만들어 반대쪽 활동을 할 때에도 계정을 유지하는지 확인할 준비를 한다. */
async function signUp(page: Page, first: '의뢰인' | '프리랜서') {
  await page.goto('/sign-up');
  await page.getByLabel('이름', { exact: true }).fill('일반회원');
  await page.getByLabel('이메일').fill(randomUUID() + '@workbridge.test');
  await page.getByLabel('비밀번호', { exact: true }).fill('LocalTest!' + randomUUID());
  await page.getByRole('button', { name: '회원가입', exact: true }).click();
  await expect(page.getByText(/한 계정으로 프로젝트를 의뢰하고 다른 프로젝트에 지원/)).toBeVisible();
  await page.getByRole('button', { name: new RegExp('^' + first) }).click();
  await expect(page).toHaveURL(first === '의뢰인' ? '/me/projects' : '/projects');
  await expect(page.getByLabel('내 계정 메뉴')).toBeVisible();
}

/** 공고 게시에 필요한 회사 정보와 업종을 입력한다. */
async function fillClient(page: Page) {
  await page.getByLabel('회사명').fill('회의실공방');
  await page.getByLabel('사업 분야').selectOption({ label: '교육' });
}

/** 지원에 필요한 활동 분야와 보유 기술, 경력 및 단가를 채운다. */
async function fillFreelancer(page: Page) {
  await page.getByLabel('활동 카테고리').fill('개발');
  await page.getByLabel('경력 연수').fill('0');
  await page.getByLabel('시간당 단가').fill('30000');
  await page.getByLabel('보유 기술').fill('React, Node.js');
}

/** 지원 조건을 갖추기 위해 작업물 제목과 주소를 입력해 등록한다. */
async function addPortfolio(page: Page) {
  await page.getByRole('button', { name: '작업 추가' }).click();
  await page.getByLabel('작업명').fill('강의 예약');
  await page.getByLabel('작업 링크').fill('https://example.org/classes');
  await page.getByRole('button', { name: '포트폴리오 등록' }).click();
  await expect(page.getByLabel('강의 예약 공개 설정')).toBeVisible();
}

/** 프로필 저장을 요청하고 응답이 돌아온 뒤 다음 활동으로 넘어간다. */
async function save(page: Page) {
  // 버튼 클릭 전에 해당 프로필 요청의 응답을 기다리도록 설정한다.
  const submitted = page.waitForResponse(
    (r) => new URL(r.url()).pathname === '/api/v1/me/profile' && r.request().method() === 'PATCH',
  );
  await page.getByRole('button', { name: '프로필 저장' }).click();
  expect((await submitted).ok()).toBe(true);
  await expect(page.getByRole('button', { name: '프로필 저장' })).toBeDisabled();
}

/** 다른 검사의 공고와 구별할 제목으로 작성 단계를 진행하고 모집을 시작한다. */
async function publish(page: Page, title: string) {
  await page.goto('/projects/new');
  await page.getByLabel('프로젝트 제목').fill(title);
  await expect(page.getByRole('button', { name: '프로필 보완하기' })).toHaveCount(0);
  await page.getByLabel('분야').selectOption({ label: '개발' });
  await page
    .getByLabel('프로젝트 설명')
    .fill('소규모 공방에서 운영하는 강의 예약 화면을 개발해 주세요.');
  const next = page.getByRole('button', { name: '다음', exact: true });
  await next.click();
  await page.getByLabel('예산 (원)').fill('300000');
  await page.getByLabel('예상 작업 기간').fill('7');
  await page
    .getByLabel('지원 마감일')
    .fill(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  await next.click();
  await page.getByRole('button', { name: '모집 시작' }).click();
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: '지원하기', exact: true })).toHaveCount(0);
  return new URL(page.url()).pathname.split('/').pop()!;
}

test('첫 선택과 관계없이 서로 직접 의뢰하고 수락해 같은 계약에서 협의를 시작한다', async ({
  page: client,
  browser,
  baseURL,
}) => {
  expect(baseURL).toBe('http://localhost:3101');
  const worker = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 } });
  try {
    // 두 사람 모두 가입 때 고른 첫 활동과 반대되는 일을 시킨다. 여기서 client와 worker는 이번 계약에서의 역할이다.
    await signUp(client, '프리랜서');
    await client.goto('/me/profile');
    await client.getByLabel('자기소개').fill('공방의 강의 예약 페이지를 의뢰합니다.');
    await fillClient(client);
    await save(client);
    const title = '공방 강의 예약 ' + randomUUID().slice(0, 8);
    const projectId = await publish(client, title);

    await signUp(worker, '의뢰인');
    await worker.goto('/me/profile');
    await worker.getByLabel('자기소개').fill('교육기관 예약 화면을 만듭니다.');
    await fillFreelancer(worker);
    await save(worker);
    await addPortfolio(worker);
    const profile = await worker
      .getByRole('link', { name: '프리랜서 프로필 보기' })
      .getAttribute('href');
    expect(profile).toMatch(/^\/freelancers\/[a-zA-Z0-9_-]+$/);
    // 상대방이 먼저 목록을 열어 둔 상황에서 새로고침 없이 의뢰가 도착하는지 확인한다.
    await worker.goto('/invitations');
    await expect(worker.getByText('아직 주고받은 의뢰가 없습니다')).toBeVisible();
    await client.goto(profile!);
    await client.getByRole('button', { name: '직접 의뢰하기', exact: true }).click();
    await client.getByLabel('모집 중인 프로젝트').selectOption(projectId);
    const request = '강의 예약 화면을 제작해 주실 수 있나요?';
    await client.getByLabel('의뢰 내용').fill(request);
    await client.getByRole('button', { name: '의뢰 보내기', exact: true }).click();
    await expect(client).toHaveURL('/invitations');

    await expect(worker.getByText(request, { exact: true })).toBeVisible({ timeout: 10_000 });
    await worker.getByRole('button', { name: '의뢰 수락', exact: true }).click();
    await worker.getByRole('button', { name: '수락하고 협의하기', exact: true }).click();
    await expect(worker).toHaveURL(/\/contracts\/[a-zA-Z0-9_-]+$/);
    await expect(worker.getByRole('button', { name: '제안 보내기', exact: true })).toBeVisible();
    await expect(client.getByText('수락 완료', { exact: true })).toBeVisible({ timeout: 10_000 });
    await client.goto('/contracts');
    await client.getByRole('link', { name: new RegExp(title) }).click();
    await expect(client).toHaveURL(worker.url());
    await expect(client.getByLabel('계약 금액 (원)')).toHaveValue('300000');
    await expect(client.getByRole('link', { name: '결제하기' })).toHaveCount(0);
  } finally {
    await worker.close();
  }
});

for (const first of ['의뢰인', '프리랜서'] as const) {
  test(
    '첫 선택이 ' + first + '여도 한 계정에서 의뢰와 지원 메뉴를 모두 사용하고 프로필을 관리한다',
    async ({ page, baseURL }) => {
      expect(baseURL).toBe('http://localhost:3101');
      await page.setViewportSize({ width: 390, height: 844 });
      await signUp(page, first);
      const client = first === '의뢰인';
      await page.getByLabel('내 계정 메뉴').click();
      for (const name of [
        '내 프로젝트',
        '지원 내역',
        '직접 의뢰',
        '계약 관리',
        '수익 내역',
        '결제 내역',
      ]) {
        await expect(page.getByRole('menuitem', { name, exact: true })).toBeVisible();
      }
      await expect(page.getByRole('menuitem', { name: /체험/ })).toHaveCount(0);
      await expect(page.locator('main [data-aria-hidden="true"]')).toHaveCount(0);
      await page.getByRole('menuitem', { name: '내 프로필', exact: true }).click();
      await expect(page.getByLabel('회사명')).toBeVisible();
      await expect(page.getByLabel('활동 카테고리')).toBeVisible();
      const clientProfile = page.getByRole('link', { name: '의뢰인 프로필 보기' });
      const freelancerProfile = page.getByRole('link', { name: '프리랜서 프로필 보기' });
      await expect(client ? clientProfile : freelancerProfile).toBeVisible();
      await expect(client ? freelancerProfile : clientProfile).toHaveCount(0);
      const intro = '소규모 교육 프로그램을 운영하며 개발도 합니다.';
      await page.getByLabel('자기소개').fill(intro);
      if (client) await fillClient(page);
      else await fillFreelancer(page);
      await save(page);
      await page.reload();
      await expect(page.getByLabel('자기소개')).toHaveValue(intro);
      if (client) await fillFreelancer(page);
      else await fillClient(page);
      await save(page);
      await expect(clientProfile).toBeVisible();
      await expect(freelancerProfile).toBeVisible();
      await expect(page.getByText(/프로젝트 게시 전에/)).toHaveCount(0);
      await expect(page.getByText(/지원서 제출 전에/)).toBeVisible();
      await addPortfolio(page);
      await expect(page.getByText(/지원서 제출 전에/)).toHaveCount(0);
      await page.reload();
      await expect(page.getByLabel('자기소개')).toHaveValue(intro);
      await expect(page.getByLabel('회사명')).toHaveValue('회의실공방');
      await expect(page.getByLabel('경력 연수')).toHaveValue('0');
      await expect(page.getByLabel('보유 기술')).toHaveValue('React, Node.js');
      await expect(page.getByLabel('강의 예약 공개 설정')).toHaveAttribute('aria-pressed', 'false');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
        true,
      );
      await page.goto('/me/projects');
      await expect(page.getByText('등록한 프로젝트가 없어요')).toBeVisible();
      await page.goto('/me/applications');
      await expect(page.getByText('아직 지원한 프로젝트가 없어요')).toBeVisible();
    },
  );
}
