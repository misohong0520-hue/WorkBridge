/*
 * frontend/e2e/market은 예시 회원과 공고를 넣은 임시 DB로 브라우저 동작을 검사한다.
 * 지원과 직접 의뢰의 계약서 열기와 PDF 다운로드를 확인하고, 카드 승인 실패 후 재시도까지 검사한다.
 */

import { expect, type Page, test } from '@playwright/test';

import { expectNoHorizontalScroll, openContractDocument, signUp } from '../helpers/browser';

const projectPath = '/projects/wb-market-project-02';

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

/** 거래를 다시 열어 결제, 검수와 후기까지 마친 뒤 목록의 링크와 대조할 계약 경로를 돌려준다. */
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
  const path = new URL(url).pathname;
  await openContractDocument(page, path, false);
  await page.getByLabel('서명자 이름').fill('시험회원');
  await page.getByRole('checkbox', { name: /전자서명에 동의/ }).check();
  await click('계약서 서명');
  await expect(page.getByRole('button', { name: '결제 요청' })).toBeEnabled();
  await expect(page.getByRole('button', { name: '계약서 PDF 다운로드' })).toBeEnabled();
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
  const receipt = page.locator('dl').filter({ hasText: '프리랜서 정산액' });
  await expect(receipt.locator('dd')).toHaveText(['1,000원', '−100원', '900원']);
  await page.getByRole('radio', { name: '5점' }).check();
  await page.getByLabel('후기 내용').fill('구체적인 설명 덕분에 일정에 맞게 진행했습니다.');
  await click('후기 등록하기');
  await expect(page.getByRole('heading', { name: '상호 후기' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: '상호 후기' })).toBeVisible();
  await expect(page.getByText(/시연|테스트|모의|체험/)).toHaveCount(0);
  // 완료한 거래도 목록에서 다시 열 수 있어야 하며, 자동 서명과 회원 서명을 함께 표시한다.
  await openContractDocument(page, path, true);
  await expect(page.getByText(/자동 서명/)).toBeVisible();
  await expect(page.getByText('시험회원 서명 완료')).toBeVisible();
  return path;
}

// 같은 금액으로 진행한 두 거래가 서로 다른 계약으로 남고, 각 목록에서 올바른 계약을 여는지 확인한다.
test('일반 계정 한 개로 지원과 직접 의뢰를 각각 재개하고 모의 결제, 정산, 상호 후기를 마친다', async ({
  page,
  baseURL,
}) => {
  expect(baseURL).toBe('http://localhost:3101');
  await page.setViewportSize({ width: 390, height: 844 });
  await signUp(page, '의뢰인', '시험회원');
  const application = await practice(page, true);
  // 지원을 마친 공고는 추천에서 빠지더라도 직접 저장한 북마크에는 남아야 한다.
  const project = page.locator('a[href="' + projectPath + '"]');
  await page.goto('/me/recommendations');
  const empty = page.getByText('추천할 프로젝트가 없습니다');
  await expect(page.getByRole('article').or(empty).first()).toBeVisible();
  await expect(project).toHaveCount(0);
  await page.goto('/me/bookmarks');
  await expect(project).toBeVisible();
  const invitation = await practice(page, false);
  expect(invitation).not.toBe(application);
  // 별도의 계약서 확인 링크는 제외하고 거래 제목 링크가 목록별로 하나씩 유지되는지 확인한다.
  const items = page.locator('a[href^="/contracts/orders/"]:not([href*="#"])');
  for (const [url, contract] of [
    ['/me/applications', application],
    ['/invitations', invitation],
    ['/me/payments', invitation],
    ['/me/earnings', application],
  ]) {
    await page.goto(url);
    await expect(items).toHaveCount(1);
    await expect(items).toHaveAttribute('href', contract);
    await expect(page.getByText(/아직 지원한|아직 주고받은|조건에 맞는 거래가 없습니다/)).toHaveCount(0);
    if (url === '/me/earnings')
      await expect(items.getByText('수수료 100원 · 순지급액 900원', { exact: true })).toBeVisible();
  }
  await page.goto('/contracts');
  await expect(items).toHaveCount(2);
  await expect(page.getByText('아직 계약이 없습니다')).toHaveCount(0);
  await expect(page.locator(`a[href="${application}"]`)).toBeVisible();
  await page.locator(`a[href="${invitation}"]`).click();
  await expect(page).toHaveURL(invitation);
  await expect(page.getByRole('heading', { name: '상호 후기' })).toBeVisible();

  // PDF로 시작해도 전송 중 끊긴 응답은 저장하지 않는다. 같은 화면에서 다시 받을 수 있어야 한다.
  const pdfButton = page.getByRole('button', { name: '계약서 PDF 다운로드' });
  await page.route(
    '**/api/v1/practice/*/pdf',
    (route) => route.fulfill({ contentType: 'application/pdf', body: '%PDF-1.4\n' }),
    { times: 1 },
  );
  const files: string[] = [];
  page.on('download', (file) => files.push(file.suggestedFilename()));
  await pdfButton.click();
  await expect(page.getByText(/계약서를 내려받지 못했습니다/)).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expect(page).toHaveURL(invitation);
  expect(files).toHaveLength(0);
  const [retried] = await Promise.all([page.waitForEvent('download'), pdfButton.click()]);
  expect(await retried.failure()).toBeNull();
  expect(files).toHaveLength(1);
});

// 결제 복귀와 재조회에서 각각 한 번만 요청하고 거절이 확정된 뒤 갱신한 거래 버전으로만 재시도한다.
test('카드 복귀와 승인 재확인에서 실패가 확정되면 이유를 보여 주고 다시 결제할 수 있다', async ({
  page,
}) => {
  await signUp(page, '의뢰인', '시험회원');
  const id = 'practice-payment';
  const api = '**/api/v1/practice/' + id;
  const path = '/contracts/orders/' + id;
  const message = '카드 결제가 완료되지 않았습니다. 다시 시도해 주세요.';
  const declined = { status: 409, json: { code: 'PAYMENT_DECLINED', message } };
  // 외부 결제창을 열지 않고 복귀 정보에 대한 서버 거절만 재현한다.
  const calls: unknown[] = [];
  // 같은 거래에 대한 변경 요청을 순서대로 기록해 재확인 중 중복 승인이나 새 결제가 없는지 확인한다.
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/api/v1/practice/' + id + '/') && request.method() !== 'OPTIONS')
      calls.push([request.method(), path.split('/').at(-1), request.postDataJSON()]);
  });
  await page.route(api + '/confirm', (route) => route.fulfill(declined));
  await page.goto(path + '/success?orderId=first_order&paymentKey=local_test&amount=1000');
  await expect(page.getByRole('alert').filter({ hasText: message })).toBeVisible();

  // 이후 승인 여부가 불분명한 주문을 가정한다. 재확인에서 실패가 확정되면 새 버전이 조회된다.
  const trade = {
    id,
    kind: 'APPLY',
    title: '수강 신청 화면',
    counterpart: '김하늘',
    scope: '신청 화면 제작',
    amount: 1000,
    duration: 1,
    signer: '시험회원',
    fee: null,
    net: null,
  };
  let pending = true;
  await page.route(api, (route) =>
    route.fulfill({
      json: {
        ...trade,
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
  await page.getByRole('link', { name: '계약서로 돌아가기' }).click();
  await expect(page).toHaveURL(path);
  const pay = page.getByRole('button', { name: '결제 요청', exact: true });
  const lookup = page.getByRole('button', { name: '승인 결과 다시 확인' });
  await expect(lookup).toBeEnabled();
  await expect(pay).toHaveCount(0);
  await lookup.click();
  await expect(pay).toBeEnabled();
  await expect(lookup).toHaveCount(0);
  await expect(page.getByText(message, { exact: true })).toBeVisible();
  // 재시도 버튼이 거절 전의 버전을 보내면 서버가 거부하므로 실제로 전송한 내용까지 대조한다.
  await page.route(api + '/actions', (route) =>
    route.fulfill({
      json: { ...trade, status: 'ACTIVE', provider: 'MOCK', version: 3, paymentPending: false },
    }),
  );
  await pay.click();
  await expect(page.getByRole('heading', { name: '결제 완료' })).toBeVisible();
  expect(calls).toEqual([
    ['POST', 'confirm', { orderId: 'first_order', paymentKey: 'local_test', amount: 1000 }],
    ['POST', 'reconcile', {}],
    ['POST', 'actions', { action: 'PAY', version: 2 }],
  ]);
});
