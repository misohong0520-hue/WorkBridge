/*
 * frontend/e2e는 사용자의 화면 조작과 서버 응답을 Playwright로 함께 검증한다.
 * 토스 결제창 복귀와 승인 재조회, 결제사 대조 중인 거래의 화면과 작업 제한을 검사한다.
 */

import { expect, type Page, test } from '@playwright/test';

const order = {
  contractId: 'test-contract',
  orderId: 'wb_test_order',
  amount: 350_000,
  status: 'READY',
  provider: 'TOSS',
};
const contractPath = '/contracts/' + order.contractId;
const checkout = contractPath + '/payment';
const client = { id: 'test-client', name: '의뢰테스터', profile: { role: 'CLIENT' } };
const project = { title: '예약 관리 화면 개발' };
const clientKey = 'test_ck_fixture';
const paymentKey = 'payment-fixture';
const requestButton = '결제 요청';

// 실제 SDK 스크립트와 결제망을 호출하지 않고 리다이렉트 방식의 브라우저 동작만 재현한다.
const script = `
  window.TossPayments = key => ({
    payment: ({ customerKey }) => ({
      async requestPayment(input) {
        const action = await window.onTestCheckout({ key, customerKey, ...input });
        if (action === 'cancel' || action === 'error') {
          const code = action === 'cancel' ? 'USER_CANCEL' : 'SDK_ERROR';
          throw Object.assign(new Error('untrusted-raw-message'), { code });
        }
        const target = new URL(action === 'fail' ? input.failUrl : input.successUrl);
        target.searchParams.set('orderId', input.orderId);
        if (action === 'fail') {
          target.searchParams.set('code', 'PAY_PROCESS_CANCELED');
          target.searchParams.set('message', 'untrusted-raw-message');
        } else {
          target.searchParams.set('amount', input.amount.value);
          target.searchParams.set('paymentKey', '${paymentKey}');
        }
        location.assign(target);
      }
    })
  });
`;

type Action = 'cancel' | 'error' | 'fail' | 'success';
type Confirmation = 'HELD' | 'UNKNOWN' | 'rejected';

/** 결제창과 서버 응답을 지정한 순서로 대체하고 주문, 승인과 재조회 기록을 반환해 중복 호출을 검증한다. */
async function setupCheckout(page: Page, actions: Action[] = [], confirmation: Confirmation = 'HELD') {
  const requests: unknown[] = [];
  const confirmations: unknown[] = [];
  const lookups: string[] = [];
  // 브라우저의 가짜 결제창이 호출할 함수를 연결한다. 요청할 때마다 배열에서 다음 결과 하나를 꺼낸다.
  await page.exposeFunction('onTestCheckout', (input: unknown) => {
    requests.push(input);
    return actions.shift() ?? 'success';
  });
  // 외부로 나가는 요청은 차단한다. 아래에서 따로 지정한 SDK 주소는 로컬에 작성한 스크립트로 응답한다.
  await page.route(
    (url) => url.hostname !== 'localhost' && url.hostname !== '127.0.0.1',
    (route) => route.abort(),
  );
  await page.route('https://js.tosspayments.com/v2/standard*', (route) =>
    route.fulfill({ contentType: 'application/javascript', body: script }),
  );
  await page.route('**/api/v1/me', (route) => route.fulfill({ json: client }));
  await page.route('**/api/v1/notifications*', (route) =>
    route.fulfill({ json: { items: [], unreadCount: 0, nextCursor: null } }),
  );
  await page.route('**/api/v1/health', (route) =>
    route.fulfill({ json: { status: 'ok', tossEnabled: true, tossClientKey: clientKey } }),
  );
  await page.route('**/api/v1' + contractPath, (route) =>
    route.fulfill({ json: { client, project, amount: order.amount, status: 'SIGNED', payments: [] } }),
  );
  await page.route('**/api/v1' + contractPath + '/orders', (route) => route.fulfill({ json: order }));
  await page.route('**/api/v1/payments/confirm', (route) => {
    confirmations.push(route.request().postDataJSON());
    if (confirmation === 'rejected')
      return route.fulfill({ status: 400, json: { message: 'untrusted-raw-message' } });
    return route.fulfill({ json: { ...order, status: confirmation } });
  });
  // 재조회와 새 승인을 따로 세어 결과가 불분명할 때 기존 주문만 확인하고 중복 승인하지 않는지 구별한다.
  await page.route('**/api/v1/payments/' + order.orderId + '/reconcile', (route) => {
    lookups.push(route.request().method());
    return route.fulfill({ json: { ...order, status: 'HELD' } });
  });
  return { requests, confirmations, lookups };
}

// 회원 확인에 실패하면 계약을 바로 조회하지 않고, 회원을 다시 확인한 뒤 결제를 열어야 한다.
test('회원 조회가 일시적으로 실패해도 다시 시도하면 결제 화면을 연다', async ({ page }) => {
  await setupCheckout(page);
  await page.route('**/api/v1/me', (route) => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await page.goto(checkout);
  await expect(
    page.getByRole('alert').filter({ hasText: '회원 정보를 확인할 수 없습니다.' }),
  ).toBeVisible();
  await page.getByRole('button', { name: '다시 시도' }).click();
  await expect(page.getByRole('button', { name: requestButton })).toBeEnabled();
});

// 브라우저 시계를 다음 계약 조회 시각으로 옮겨 앞서 확인한 승인 결과가 이후 정산 결과를 가리지 않는지 검사한다.
test('승인 재조회 후 계약이 정산되면 같은 화면에 정산 완료를 표시한다', async ({ page }) => {
  await page.clock.install();
  const { lookups } = await setupCheckout(page);
  let settled = false;
  await page.route('**/api/v1' + contractPath, (route) =>
    route.fulfill({
      json: {
        client,
        project,
        amount: order.amount,
        status: settled ? 'COMPLETED' : 'SIGNED',
        payments: [{ ...order, status: settled ? 'RELEASED' : 'UNKNOWN', needsCheck: !settled }],
      },
    }),
  );
  await page.goto(checkout);
  await page.getByRole('button', { name: '승인 결과 다시 조회' }).click();
  await expect(page.getByText('결제 승인', { exact: true })).toBeVisible();
  await expect(page.getByText(/결제사 확인이 끝날 때까지/)).toHaveCount(0);
  settled = true;
  await page.clock.fastForward(16_000);
  await expect(page.getByText('정산 완료', { exact: true })).toBeVisible();
  expect(lookups).toEqual(['POST']);
});

// 같은 보관 상태에서도 대조 중에는 작업을 막고, 다음 계약 조회에서 문제가 풀리면 각 당사자의 입력을 다시 연다.
for (const { status, buttons } of [
  { status: 'ACTIVE', buttons: ['진행률 기록', '결과물 제출'] },
  { status: 'DELIVERED', buttons: ['검수 완료', '수정 요청'] },
]) {
  test('결제사 확인 중에는 ' + buttons.join('·') + '을 보류한다', async ({ page }) => {
    await page.clock.install();
    await setupCheckout(page);
    const freelancer = { id: 'test-worker', name: '작업테스터', profile: { role: 'FREELANCER' } };
    const reviewing = status === 'DELIVERED';
    const delivery = {
      id: 'first',
      version: 1,
      message: '납품한 결과물',
      createdAt: new Date().toISOString(),
    };
    let needsCheck = true;
    await page.route('**/api/v1/me', (route) =>
      route.fulfill({ json: reviewing ? client : freelancer }),
    );
    await page.route('**/api/v1' + contractPath + '/messages', (route) =>
      route.fulfill({ json: { items: [], nextBefore: null } }),
    );
    await page.route('**/api/v1' + contractPath, (route) =>
      route.fulfill({
        json: {
          id: order.contractId,
          client,
          freelancer,
          project,
          amount: order.amount,
          duration: 5,
          status,
          payments: [{ ...order, status: 'HELD', needsCheck }],
          progress: [],
          deliveries: reviewing ? [delivery] : [],
        },
      }),
    );
    // 의뢰인이 이전 결제 주소를 열어도 승인을 다시 요청하지 않도록 안내한다.
    if (reviewing) {
      await page.goto(checkout);
      await expect(page.getByText(/다시 결제할 필요는 없습니다/)).toBeVisible();
      await expect(page.getByRole('button', { name: requestButton })).toHaveCount(0);
    }
    await page.goto(contractPath);
    const notice = page.getByText(/결제사 확인이 끝날 때까지/);
    await expect(notice).toBeVisible();
    if (reviewing) await expect(page.getByText(delivery.message)).toBeVisible();
    for (const name of buttons) await expect(page.getByRole('button', { name })).toHaveCount(0);
    needsCheck = false;
    await page.clock.fastForward(16_000);
    await expect(notice).toHaveCount(0);
    for (const name of buttons) await expect(page.getByRole('button', { name })).toBeEnabled();
  });
}

test('카드 결제창을 닫은 뒤 같은 주문을 다시 요청하고 승인 결과를 한 번만 확인한다', async ({
  page,
}) => {
  const { requests, confirmations } = await setupCheckout(page, ['cancel', 'success']);
  await page.goto(checkout);
  const origin = new URL(page.url()).origin;
  await expect(page.getByText('토스페이먼츠 · 카드')).toBeVisible();
  await page.getByRole('button', { name: requestButton }).click();
  await expect(page.getByRole('alert').filter({ hasText: '결제를 취소했습니다' })).toBeVisible();
  await expect(page.getByText('untrusted-raw-message')).toHaveCount(0);
  expect(confirmations).toHaveLength(0);
  await page.getByRole('button', { name: '결제 다시 시도' }).click();
  await expect(page.getByText('350,000원 · 토스 카드 결제')).toBeVisible();
  await expect(page.getByText('결제 승인')).toBeVisible();
  const expected = {
    key: clientKey,
    customerKey: '@@ANONYMOUS',
    method: 'CARD',
    amount: { currency: 'KRW', value: order.amount },
    orderId: order.orderId,
    orderName: project.title,
    successUrl: origin + '/payments/success',
    failUrl: origin + '/payments/fail?contractId=' + order.contractId,
  };
  expect(requests).toEqual([expected, expected]);
  expect(confirmations).toEqual([{ orderId: order.orderId, amount: order.amount, paymentKey }]);
});

test('승인 결과가 불명확하면 재승인 없이 기존 주문을 조회한다', async ({ page }) => {
  const { confirmations, lookups } = await setupCheckout(page, [], 'UNKNOWN');
  await page.goto(checkout);
  await page.getByRole('button', { name: requestButton }).click();
  await page.getByRole('button', { name: '승인 결과 다시 조회' }).click();
  await expect(page.getByText('결제 승인')).toBeVisible();
  expect(confirmations).toHaveLength(1);
  expect(lookups).toEqual(['POST']);
});

test('SDK 오류와 실패 리다이렉트에서는 원문을 숨기고 수동으로만 재시도한다', async ({ page }) => {
  const { confirmations } = await setupCheckout(page, ['error', 'fail']);
  await page.goto(checkout);
  await page.getByRole('button', { name: requestButton }).click();
  await expect(page.getByText(/토스 결제창을 열 수 없습니다/)).toBeVisible();
  await expect(page.getByText('untrusted-raw-message')).toHaveCount(0);
  await page.getByRole('button', { name: '결제 다시 시도' }).click();
  await expect(page.getByRole('heading', { name: '결제를 취소했습니다' })).toBeVisible();
  await expect(page.getByText('untrusted-raw-message')).toHaveCount(0);
  await page.getByRole('link', { name: '결제 화면으로 돌아가기' }).click();
  await expect(page.getByRole('button', { name: requestButton })).toBeEnabled();
  expect(confirmations).toHaveLength(0);
});

test('콜백 정보가 누락되거나 승인이 거절되면 보관 완료로 표시하지 않는다', async ({ page }) => {
  const { confirmations } = await setupCheckout(page, [], 'rejected');
  await page.goto('/payments/success?orderId=' + order.orderId + '&amount=350000');
  await expect(page.getByText('결제 확인에 필요한 정보가 누락되었습니다.')).toBeVisible();
  expect(confirmations).toHaveLength(0);
  await page.goto(checkout);
  await page.getByRole('button', { name: requestButton }).click();
  await expect(page.getByText(/승인 결과를 확인할 수 없습니다/)).toBeVisible();
  await expect(page.getByText('untrusted-raw-message')).toHaveCount(0);
  await expect(page.getByText('결제 승인')).toHaveCount(0);
  expect(confirmations).toHaveLength(1);
});

test('서버가 테스트 공개키를 제공하지 않으면 결제 요청을 열지 않는다', async ({ page }) => {
  const { requests, confirmations } = await setupCheckout(page);
  await page.route('**/api/v1/health', (route) =>
    route.fulfill({ json: { status: 'ok', tossEnabled: true } }),
  );
  await page.goto(checkout);
  await expect(page.getByText(/결제 준비 중입니다/)).toBeVisible();
  await expect(page.getByRole('button', { name: requestButton })).toBeDisabled();
  expect(requests).toHaveLength(0);
  expect(confirmations).toHaveLength(0);
});
