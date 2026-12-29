/*
 * frontend/e2e는 실제 브라우저에서 회원별 화면과 서버 응답을 함께 검증한다.
 * 이 파일은 임시 서버에 직접 의뢰를 보내고 알림 수신과 이동, 다음 페이지와 거절·철회·만료 결과를 확인한다.
 */

import { randomUUID } from 'node:crypto';

import { expect, type Page, test } from '@playwright/test';

test.skip(
  !process.env.WORKBRIDGE_TRADE_DIR || process.env.WORKBRIDGE_MARKET_UI === '1',
  '임시 거래 테스트 DB만 사용합니다.',
);

const web = 'http://localhost:3101';

/** 해당 브라우저의 로그인 세션으로 임시 서버에만 요청한다. 준비가 실패하면 화면 검사 전에 멈춘다. */
async function post(page: Page, path: string, data?: object) {
  const response = await page.request.post('http://localhost:4101/api/' + path, {
    headers: { Origin: web },
    data,
  });
  await expect(response).toBeOK();
  return response.json();
}

/** 두 계정의 의뢰 내역을 다른 검사와 분리하고 발송 대상이 될 회원 번호를 반환한다. */
async function register(page: Page, role: 'CLIENT' | 'FREELANCER') {
  const { user } = await post(page, 'auth/sign-up/email', {
    name: role === 'CLIENT' ? '공방 대표' : '예약 개발자',
    email: randomUUID() + '@workbridge.test',
    password: randomUUID(),
  });
  const fields =
    role === 'CLIENT'
      ? { companyName: '공방', industry: '교육' }
      : { category: '개발', skills: ['React'], yearsExperience: 2, hourlyRate: 50000 };
  await post(page, 'v1/me/profile', { role, bio: '공방 예약 서비스', ...fields });
  return user.id as string;
}

/** 한 공고에 대기 의뢰는 하나만 가능하다. 매번 새 공고를 게시해 한 건을 보내고 마감할 때 쓸 경로를 돌려준다. */
async function sendInvitation(page: Page, freelancerId: string, index: number) {
  const draft = await post(page, 'v1/projects', {
    title: '강의실 예약 ' + index + '호',
    description: '예약 화면을 만들어 주세요.',
    category: '개발',
    budget: 300000,
    duration: 7,
    deadline: new Date(Date.now() + 7 * 86400000).toISOString(),
  });
  const path = 'v1/projects/' + draft.id;
  const { version } = await post(page, path + '/publish');
  await post(page, 'v1/invitations', {
    projectId: draft.id,
    projectVersion: version,
    freelancerId,
    message: index + '호 예약 요청',
  });
  return path;
}

/** 서로 다른 공고에 11건을 보내고 별도 공고 하나는 바로 마감한다. */
async function sendHistory(page: Page, freelancerId: string) {
  for (let index = 1; index <= 12; index++) {
    const path = await sendInvitation(page, freelancerId, index);
    if (index === 12) await post(page, path + '/close');
  }
}

/** 첫 페이지에서 제외된 가장 오래된 요청이 추가 조회 후 한 번만 나타나는지 검사한다. */
async function loadOlder(page: Page) {
  const rows = page.getByRole('list', { name: '회원 간 직접 의뢰' }).getByRole('listitem');
  const more = page.getByRole('button', { name: '의뢰 더 보기' });
  await expect(rows).toHaveCount(10);
  await expect(page.getByText('1호 예약 요청', { exact: true })).toHaveCount(0);
  await more.click();
  await expect(rows).toHaveCount(11);
  await expect(page.getByText('1호 예약 요청', { exact: true })).toHaveCount(1);
  await expect(more).toHaveCount(0);
}

// 최초 목록이 늦게 도착해도 실시간 알림을 놓치지 않고, 다른 탭의 읽음과 실제 의뢰 화면까지 이어져야 한다.
test('첫 조회 중 받은 직접 의뢰 알림을 열면 의뢰 목록으로 이동하고 다른 탭도 읽음으로 바뀐다', async ({
  page: client,
  browser,
  baseURL,
}) => {
  expect(baseURL).toBe(web);
  // 프리랜서 탭 두 개만 같은 로그인 쿠키를 쓰도록 의뢰인과 분리한 브라우저 환경을 만든다.
  const workerSession = await browser.newContext({ baseURL });
  const worker = await workerSession.newPage();
  // 첫 요청이 빈 알림함을 읽은 뒤 실제 의뢰가 도착할 때까지 응답 전송만 보류한다.
  const pending = Promise.withResolvers<void>();
  const snapshot = Promise.withResolvers<void>();
  try {
    await register(client, 'CLIENT');
    const workerId = await register(worker, 'FREELANCER');
    await worker.route(
      '**/api/v1/notifications',
      async (route) => {
        const response = await route.fetch();
        snapshot.resolve();
        await pending.promise;
        await route.fulfill({ response });
      },
      { times: 1 },
    );
    await Promise.all([
      worker.goto('/notifications'),
      snapshot.promise,
      // 개발 서버의 화면 갱신용 연결은 알림을 받을 수 없으므로 Socket.IO만 기다린다.
      worker.waitForEvent('websocket', (socket) => new URL(socket.url()).pathname === '/socket.io/'),
    ]);
    await sendInvitation(client, workerId, 1);
    await expect(worker.getByText('새 알림이 도착했습니다.')).toBeVisible();
    pending.resolve();
    const notice = worker.getByRole('button', { name: /새로운 직접 의뢰가 도착했습니다/ });
    await expect(notice).toBeVisible({ timeout: 5000 });
    const other = await workerSession.newPage();
    await Promise.all([
      other.waitForEvent('websocket', (socket) => new URL(socket.url()).pathname === '/socket.io/'),
      other.goto('/notifications'),
    ]);
    await expect(other.getByText('읽지 않은 알림 1개')).toBeVisible();
    await notice.click();
    await expect(worker).toHaveURL(web + '/invitations');
    await expect(worker.getByText('1호 예약 요청', { exact: true })).toBeVisible();
    await expect(other.getByText('읽지 않은 알림 0개')).toBeVisible();
    await expect(other.getByRole('link', { name: '알림, 읽지 않음 0개' })).toBeVisible();
    // 소켓이 열린 동안 쿠키가 사라지면 개별 읽음과 일괄 읽음 모두 거절되고 알림 내용도 사라져야 한다.
    await sendInvitation(client, workerId, 2);
    await worker.goto('/notifications');
    await expect(worker.getByText('읽지 않은 알림 1개')).toBeVisible();
    await expect(other.getByText('읽지 않은 알림 1개')).toBeVisible();
    await workerSession.clearCookies();
    await Promise.all([
      worker.getByRole('button', { name: /강의실 예약 2호/ }).click(),
      other.getByRole('button', { name: '모두 읽음' }).click(),
    ]);
    for (const tab of [worker, other]) {
      await expect(tab.getByRole('heading', { name: '로그인이 필요합니다' })).toBeVisible();
      await expect(tab.getByText('새로운 직접 의뢰가 도착했습니다.')).toHaveCount(0);
      await expect(tab).toHaveURL(web + '/notifications');
    }
  } finally {
    pending.resolve();
    await workerSession.close();
  }
});

test('의뢰 목록을 이어 읽고 두 회원이 거절·취소·만료 결과를 확인한다', async ({
  page: client,
  browser,
  baseURL,
}) => {
  expect(baseURL).toBe(web);
  const worker = await browser.newPage({ baseURL, viewport: { width: 360, height: 800 } });
  try {
    await register(client, 'CLIENT');
    const workerId = await register(worker, 'FREELANCER');
    await sendHistory(client, workerId);
    await client.goto('/invitations?direction=sent&status=PENDING');
    await worker.goto('/invitations?direction=received&status=PENDING');
    await loadOlder(worker);
    await loadOlder(client);
    // 마지막 페이지의 의뢰를 거절하면 양쪽에서 한 페이지 분량만 남아야 한다.
    const first = worker
      .getByRole('listitem')
      .filter({ has: worker.getByText('1호 예약 요청', { exact: true }) });
    await first.getByRole('button', { name: '거절', exact: true }).click();
    await worker.getByRole('button', { name: '의뢰 거절하기' }).click();
    await expect(client.getByText('1호 예약 요청', { exact: true })).toHaveCount(0);
    await client.getByLabel('의뢰 상태').selectOption('DECLINED');
    await expect(client.getByText('1호 예약 요청', { exact: true })).toBeVisible();

    // 보낸 사람이 두 번째 의뢰를 취소하면 수신자는 새로고침 없이 같은 결과를 확인할 수 있다.
    await client.getByLabel('의뢰 상태').selectOption('PENDING');
    const second = client.getByRole('listitem').filter({ hasText: '2호 예약 요청' });
    await second.getByRole('button', { name: '의뢰 취소' }).click();
    await client.getByRole('button', { name: '보낸 의뢰 취소하기' }).click();
    await expect(worker.getByText('2호 예약 요청', { exact: true })).toHaveCount(0);
    await worker.getByLabel('의뢰 상태').selectOption('WITHDRAWN');
    await expect(worker.getByText('2호 예약 요청', { exact: true })).toBeVisible();
    await worker.getByLabel('의뢰 상태').selectOption('EXPIRED');
    await expect(worker).toHaveURL(/status=EXPIRED/);
    await worker.reload();
    await expect(worker.getByRole('button', { name: '받은 의뢰' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(worker.getByText('공고 모집이 끝나 이 의뢰가 만료되었습니다.')).toBeVisible();
    await expect(worker.getByRole('button', { name: '의뢰 수락' })).toHaveCount(0);
    await expect(worker.getByText(/예산 300,000원/)).toHaveCount(0);
  } finally {
    await worker.close();
  }
});
