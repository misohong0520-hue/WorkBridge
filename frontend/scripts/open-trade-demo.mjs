/*
 * frontend/scripts는 브라우저에서 거래 화면과 API를 검사하는 도구를 모은다.
 * 이 파일은 거래 번호와 실행 모드를 받아 공개 페이지와 계약 당사자별 화면을 Chrome에서 확인한다.
 */

import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';

import { chromium, expect } from '@playwright/test';

const host = 'https://workbridge.hongsik.blog';
const [pair, mode] = process.argv.slice(2);
const check = mode === 'check';
const path = '/contracts/trade-contract-' + pair;
const timeout = 25_000;
// API가 로그인 화면 등으로 이동을 지시하면 첫 응답의 상태 코드를 그대로 검사한다.
const options = { headers: { Origin: host }, maxRedirects: 0, timeout };

// 로그인 기록이 없는 브라우저 컨텍스트에서 선택한 번호의 공개 프로필을 찾는다.
// 포트폴리오 링크가 같은 번호의 완료 공고를 가리키는지 확인하고, 검사 실패 시에도 컨텍스트를 닫는다.
async function checkPublicPages(browser) {
  const page = await browser.newPage({ baseURL: host, locale: 'ko-KR' });
  try {
    await page.goto('/freelancers?search=' + encodeURIComponent('[테스트]'));
    const profile = '/freelancers/trade-freelancer-' + pair;
    const link = page.locator('a[href="' + profile + '"]');
    await expect(link).toContainText('[테스트]', { timeout });
    await link.click();
    await expect(page.getByText(/^\[테스트\] /).first()).toBeVisible({ timeout });
    const portfolio = page.getByRole('link', { name: /링크 열기/ });
    const projectUrl = host + '/projects/trade-project-' + pair;
    await expect(portfolio).toHaveAttribute('href', projectUrl);
    await page.goto(projectUrl);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('[테스트]', { timeout });
    await expect(page.getByText('완료', { exact: true }).first()).toBeVisible({ timeout });
  } finally {
    await page.context().close();
  }
}

// 선택한 역할에 맞는 계정인지 확인한 뒤 별도 세션으로 로그인하고 정산과 양측 후기가 보이는 페이지를 반환한다.
// 로그인 도중 실패해도 정리할 수 있도록 새 컨텍스트를 호출자가 관리하는 sessions에 먼저 등록한다.
async function openContract(browser, credential, role, sessions) {
  const id = 'trade-' + role + '-' + pair;
  if (credential.email !== id + '@workbridge.test' || !credential.password)
    throw Error('Invalid account');
  // 자동 검사에서는 의뢰인은 넓은 화면, 프리랜서는 휴대폰 너비로 본다. 직접 시연할 때는 창 크기를 따른다.
  const viewport = role === 'client' ? { width: 1366, height: 880 } : { width: 390, height: 844 };
  const context = await browser.newContext({
    baseURL: host,
    locale: 'ko-KR',
    viewport: check ? viewport : null,
  });
  sessions.push(context);
  // 같은 컨텍스트의 API 요청과 페이지는 쿠키를 공유해 로그인한 역할 그대로 계약 화면을 열 수 있다.
  const login = await context.request.post('/api/auth/sign-in/email', {
    ...options,
    data: credential,
  });
  if (!login.ok() || (await login.json()).user?.id !== id) throw Error('Sign-in failed');
  const page = await context.newPage();
  await page.goto(path);
  await expect(page.getByRole('heading', { name: '거래 후기' })).toBeVisible({ timeout });
  await expect(page.getByRole('heading', { name: '정산 완료', exact: true })).toBeVisible({
    timeout,
  });
  for (const label of ['내 평가', '상대방 평가'])
    await expect(page.getByText(label, { exact: false })).toBeVisible({ timeout });
  // 자동 검사에서는 기존 전액 정산 거래의 수수료율과 후기 수를 확인한 뒤 계약 PDF와 역할별 내역도 조회한다.
  if (check) {
    const apiPath = '/api/v1' + path;
    const row = await context.request.get(apiPath, options);
    assert.equal(row.status(), 200);
    const { settlement, reviews } = await row.json();
    assert.equal(settlement.netAmount + settlement.feeAmount, settlement.amount);
    assert.equal(settlement.feeRate, 0);
    assert.equal(reviews.length, 2);
    await expect(page.getByText('기존 전액 정산 조건이 적용됐습니다.')).toBeVisible();
    const pdf = await context.request.get(apiPath + '/pdf', options);
    assert.equal(pdf.status(), 200);
    // 정상 응답처럼 보이는 오류 페이지를 걸러내기 위해 파일 맨 앞의 PDF 식별자까지 확인한다.
    assert.equal((await pdf.body()).subarray(0, 5).toString(), '%PDF-');
    const ledger = role === 'client' ? 'payments' : 'earnings';
    const summary = await context.request.get('/api/v1/me/' + ledger, options);
    assert.equal(summary.status(), 200);
    // 내역 합계에는 다른 거래도 포함될 수 있어 이 계약의 순지급액을 최소 기준으로 쓴다.
    const field = role === 'client' ? 'spentAmount' : 'netAmount';
    assert.ok((await summary.json()).summary[field] >= settlement.netAmount);
    // 일반 회원의 관리자 요청은 403, 다른 거래의 계약과 PDF는 존재 여부가 드러나지 않도록 404를 기대한다.
    assert.equal((await context.request.get('/api/v1/admin/metrics', options)).status(), 403);
    const other = '/api/v1/contracts/trade-contract-' + (pair === '01' ? '02' : '01');
    assert.equal((await context.request.get(other, options)).status(), 404);
    assert.equal((await context.request.get(other + '/pdf', options)).status(), 404);
  }
  return page;
}

// 해당 컨텍스트의 쿠키로 서버에 로그아웃을 요청하고, 성공 응답을 확인한 후 브라우저 세션을 닫는다.
async function signOut(context) {
  const result = await context.request.post('/api/auth/sign-out', { ...options, data: {} });
  assert.ok(result.ok());
  await context.close();
}

// 번호와 모드를 검증한 뒤 표준 입력에서 계정 두 개를 읽는다. show는 두 창이 닫힐 때까지 기다린다.
// check는 화면과 API 검사를 마치면 종료한다. 양쪽 모두 로그아웃을 시도하고 하나라도 실패하면 오류를 알린다.
async function main() {
  if (!/^(0[1-9]|10)$/.test(pair) || !['check', 'show'].includes(mode)) throw Error('Invalid selection');
  // 0은 표준 입력을 뜻한다. PowerShell에서 전달한 두 계정의 JSON을 읽어 앞의 인코딩 표시를 제거한다.
  const credentials = JSON.parse(readFileSync(0, 'utf8').replace(/^\uFEFF/, ''));
  const browser = await chromium.launch({ channel: 'chrome', headless: check });
  const sessions = [];
  try {
    if (check) await checkPublicPages(browser);
    // 두 페이지의 초기 API 요청이 한꺼번에 DB 연결을 점유하지 않게 순서대로 연다.
    const client = await openContract(browser, credentials[0], 'client', sessions);
    const freelancer = await openContract(browser, credentials[1], 'freelancer', sessions);
    if (!check) {
      console.log(pair + '번 의뢰인과 프리랜서 창을 열었습니다. 확인 후 두 창을 닫아 주세요.');
      // 이미 닫힌 창은 close 이벤트가 다시 오지 않으므로 아직 열려 있는 창만 기다린다.
      await Promise.all(
        [client, freelancer].map((page) => (page.isClosed() ? null : once(page, 'close'))),
      );
    }
  } finally {
    // 한쪽 로그아웃이 실패해도 다른 쪽 요청이 끝날 때까지 기다린 후 브라우저를 종료한다.
    const results = await Promise.allSettled(sessions.map(signOut));
    await browser.close();
    if (results.some((result) => result.status === 'rejected')) throw Error('Sign-out failed');
  }
  if (check)
    console.log(
      pair +
        '번 공개 프로필과 공고, 양측의 정산과 후기, PDF, 내역, 다른 계약과 관리자 화면 접근 제한을 확인했습니다.',
    );
}

// 호출자가 실패를 감지하도록 종료 코드를 설정하고, 오류 원문 대신 재시도에 필요한 안내만 출력한다.
main().catch(() => {
  console.error(
    '테스트 거래를 열지 못했습니다. 이 PC의 계정 파일과 Chrome, 서비스 상태를 확인한 후 다시 시도해 주세요.',
  );
  process.exitCode = 1;
});
