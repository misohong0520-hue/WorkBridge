/*
 * frontend/e2e는 사용자의 화면 조작과 서버 응답을 Playwright로 함께 검증한다.
 * 가입 시 첫 활동에 관계없이 같은 회원이 양쪽 활동을 할 수 있는지와 직접 의뢰의 조건 검토·응답·계약 연결을 확인한다.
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

/** 목록 새로고침 전후에 메시지가 남고 공고가 바뀌었을 때는 다시 골라야만 발송할 수 있는지 확인한다. */
async function sendUpdatedInvitation(client: Page, projectId: string, message: string) {
  const project = client.getByLabel('모집 중인 프로젝트');
  const contents = client.getByLabel('의뢰 내용');
  const refresh = client.getByRole('button', { name: '공고 목록 새로고침' });
  const send = client.getByRole('button', { name: '의뢰 보내기', exact: true });
  await project.selectOption(projectId);
  await expect(client.getByText('예산 300,000원 · 작업 기간 7일')).toBeVisible();
  await contents.fill('   ');
  await expect(send).toBeDisabled();
  await expect(client.getByText('공백 외에 의뢰 내용을 입력해 주세요.')).toBeVisible();
  await contents.fill(message);
  await expect(client.getByText(message.length + ' / 1,000자')).toBeVisible();

  // 조건이 그대로면 같은 공고를 다시 고를 필요가 없다. 목록 응답에서 실제로 본 버전을 얻는다.
  const refreshed = client.waitForResponse(
    (response) =>
      response.request().method() === 'GET' &&
      new URL(response.url()).pathname === '/api/v1/me/projects',
  );
  await refresh.click();
  const rows: { id: string; version: number }[] = await (await refreshed).json();
  const original = rows.find((row) => row.id === projectId);
  if (!original) throw new Error('직접 의뢰할 공고가 목록에서 사라졌습니다.');
  await expect(send).toBeEnabled();
  await expect(project).toHaveValue(projectId);
  await expect(contents).toHaveValue(message);

  // 다른 탭에서 예산과 기간을 수정한 상황을 같은 회원의 세션과 임시 서버로 재현한다.
  const updated = await client.request.patch('http://localhost:4101/api/v1/projects/' + projectId, {
    headers: { Origin: 'http://localhost:3101' },
    data: { version: original.version, budget: 345000, duration: 9 },
  });
  await expect(updated).toBeOK();
  const { version } = await updated.json();
  expect(version).toBeGreaterThan(original.version);
  await refresh.click();
  await expect(
    client.getByText('선택한 공고의 조건이 바뀌었거나 모집이 끝났어요. 공고를 다시 선택해 주세요.'),
  ).toBeVisible();
  await expect(project).toHaveValue('');
  await expect(contents).toHaveValue(message);
  await expect(send).toBeDisabled();
  await project.selectOption(projectId);
  await expect(client.getByText('예산 345,000원 · 작업 기간 9일')).toBeVisible();
  await expect(contents).toHaveValue(message);

  // 화면에서 재확인한 버전과 작성한 문구로 발송한 뒤 의뢰 내역을 연다.
  const sent = client.waitForRequest(
    (request) =>
      request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/invitations',
  );
  await send.click();
  expect((await sent).postDataJSON()).toMatchObject({ projectId, projectVersion: version, message });
  await expect(client).toHaveURL('/invitations');
}

/** 발신자와 수신자 각각에서 반대 방향과 처리 완료 필터는 비어 있고, 대기 중에는 새 조건이 보이는지 확인한다. */
async function checkPendingInvitation(
  page: Page,
  direction: '받은 의뢰' | '보낸 의뢰',
  message: string,
) {
  const opposite = direction === '받은 의뢰' ? '보낸 의뢰' : '받은 의뢰';
  const selected = page.getByRole('button', { name: direction, exact: true });
  const status = page.getByLabel('의뢰 상태');
  const empty = page.getByText('조건에 맞는 의뢰가 없습니다.');
  const row = page.getByRole('listitem').filter({ hasText: message });
  await expect(page.getByRole('button', { name: '전체', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: opposite, exact: true }).click();
  await expect(empty).toBeVisible();
  await expect(row).toHaveCount(0);
  await selected.click();
  await expect(selected).toHaveAttribute('aria-pressed', 'true');
  await expect(row).toContainText(direction);
  await status.selectOption('ACCEPTED');
  await expect(empty).toBeVisible();
  await expect(row).toHaveCount(0);
  await status.selectOption('PENDING');
  await expect(row).toContainText('답변 대기');
  await expect(row).toContainText('345,000원');
  await expect(row).toContainText('9일');
  // 모바일에서 필터와 공고 조건을 확인할 때 가로 스크롤이 생기지 않아야 한다.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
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
    await client.setViewportSize({ width: 390, height: 844 });
    await client.goto(profile!);
    await client.getByRole('button', { name: '직접 의뢰하기', exact: true }).click();
    const request = '강의 예약 화면을 제작해 주실 수 있나요?';
    await sendUpdatedInvitation(client, projectId, request);

    await expect(worker.getByText(request, { exact: true })).toBeVisible({ timeout: 10_000 });
    await checkPendingInvitation(worker, '받은 의뢰', request);
    await checkPendingInvitation(client, '보낸 의뢰', request);
    await worker.getByRole('button', { name: '의뢰 수락', exact: true }).click();
    await worker.getByRole('button', { name: '수락하고 협의하기', exact: true }).click();
    await expect(worker).toHaveURL(/\/contracts\/[a-zA-Z0-9_-]+$/);
    await expect(worker.getByRole('button', { name: '제안 보내기', exact: true })).toBeVisible();
    // 새로고침하지 않아도 대기 목록에서 사라지고 처리 완료 목록에 같은 계약 링크가 나타난다.
    await expect(client.getByText('조건에 맞는 의뢰가 없습니다.')).toBeVisible({ timeout: 10_000 });
    await client.getByLabel('의뢰 상태').selectOption('ACCEPTED');
    const accepted = client.getByRole('listitem').filter({ hasText: request });
    await expect(accepted).toContainText('수락 완료');
    await expect(accepted.getByRole('link', { name: '계약 보기' })).toHaveAttribute(
      'href',
      new URL(worker.url()).pathname,
    );
    await expect(accepted.getByRole('button', { name: '의뢰 취소' })).toHaveCount(0);
    await client.goto('/contracts');
    await client.getByRole('link', { name: new RegExp(title) }).click();
    await expect(client).toHaveURL(worker.url());
    await expect(client.getByLabel('계약 금액 (원)')).toHaveValue('345000');
    await expect(client.getByLabel('작업 기간 (일)')).toHaveValue('9');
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
