/*
 * frontend/e2e는 실제 브라우저에서 회원별 화면과 서버 응답을 함께 검증한다.
 * 이 파일은 두 회원 사이의 직접 의뢰와 알림, 연결 복구와 읽음, 의뢰 목록과 처리 결과를 확인한다.
 */

import { expect, type Page, test, type WebSocketRoute } from '@playwright/test';
import { z } from 'zod';

import { postTrade, publishTradeProject, registerTradeMembers, tradeWeb } from './helpers/trade-setup';

const members = { clientName: '공방 대표', workerName: '예약 개발자', bio: '공방 예약 서비스' };

/** 같은 공고에 중복 의뢰할 수 없어 매번 새 공고를 게시하고, 상세 링크 확인과 마감에 쓸 공고 번호를 돌려준다. */
async function sendInvitation(page: Page, freelancerId: string, index: number) {
  const { id, version } = await publishTradeProject(
    page,
    '강의실 예약 ' + index + '호',
    '예약 화면을 만들어 주세요.',
  );
  await postTrade(page, 'v1/invitations', {
    projectId: id,
    projectVersion: version,
    freelancerId,
    message: index + '호 예약 요청',
  });
  return id;
}

/** 서로 다른 공고에 11건을 보내고 별도 공고 하나는 바로 마감한다. */
async function sendHistory(page: Page, freelancerId: string) {
  for (let index = 1; index <= 12; index++) {
    const id = await sendInvitation(page, freelancerId, index);
    if (index === 12) await postTrade(page, 'v1/projects/' + id + '/close');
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

/** 탭에서 알림함을 열고, 개발 서버의 화면 갱신용 연결과 구별해 Socket.IO 연결을 기다린다. */
async function openInbox(page: Page) {
  await Promise.all([
    page.waitForEvent('websocket', (socket) => new URL(socket.url()).pathname === '/socket.io/'),
    page.goto('/notifications'),
  ]);
}

/** 첫 조회 도중 의뢰를 보내고 빈 응답을 풀기 전에 새 알림을 확인한다. 실패해도 보류한 요청은 정리한다. */
async function inviteDuringFirstLoad(client: Page, worker: Page, workerId: string) {
  const endpoint = '**/api/v1/notifications';
  const emptyInbox = z.object({ items: z.tuple([]), unreadCount: z.literal(0) });
  const pending = Promise.withResolvers<void>();
  let delayed = false;
  // 소켓 연결 직후 첫 요청이 취소되고 재조회될 수 있다. 새 의뢰가 없는 응답은 모두 잡아 둔다.
  await worker.route(endpoint, async (route) => {
    const response = await route.fetch();
    if (response.ok() && emptyInbox.safeParse(await response.json()).success) {
      delayed = true;
      await pending.promise;
    }
    await route.fulfill({ response });
  });
  try {
    await openInbox(worker);
    await expect.poll(() => delayed).toBe(true);
    const projectId = await sendInvitation(client, workerId, 1);
    await expect(worker.getByText('새 알림이 도착했습니다.')).toBeVisible();
    await expect(worker.getByRole('button', { name: /새로운 직접 의뢰가 도착했습니다/ })).toBeVisible();
    return projectId;
  } finally {
    // 이 탭에서는 알림 요청만 가로챈다. 보류한 응답을 모두 보낸 다음 가로채기를 해제한다.
    pending.resolve();
    await worker.unrouteAll({ behavior: 'wait' });
  }
}

/** 로그인 만료 뒤 각 탭이 실제 읽음 요청을 보내고 서버에서 거절당한 후 개인 알림을 숨기는지 확인한다. */
async function expectExpiredRead(tab: Page, button: RegExp, path: RegExp) {
  const [response] = await Promise.all([
    tab.waitForResponse(
      (reply) => reply.request().method() === 'PATCH' && path.test(new URL(reply.url()).pathname),
    ),
    tab.getByRole('button', { name: button }).click(),
  ]);
  expect(response.status()).toBe(401);
  await expect(tab.getByRole('heading', { name: '로그인이 필요합니다' })).toBeVisible();
  await expect(tab.getByText('새로운 직접 의뢰가 도착했습니다.')).toHaveCount(0);
  await expect(tab).toHaveURL(tradeWeb + '/notifications');
}

// 최초 목록이 늦게 도착해도 실시간 알림을 놓치지 않고, 다른 탭의 읽음과 실제 의뢰 화면까지 이어져야 한다.
test('첫 조회 중 받은 직접 의뢰 알림을 열면 의뢰 목록으로 이동하고 다른 탭도 읽음으로 바뀐다', async ({
  page: client,
  browser,
  baseURL,
}) => {
  expect(baseURL).toBe(tradeWeb);
  // 프리랜서 탭 두 개만 같은 로그인 쿠키를 쓰도록 의뢰인과 분리한 브라우저 환경을 만든다.
  const workerSession = await browser.newContext({ baseURL });
  const worker = await workerSession.newPage();
  try {
    const workerId = await registerTradeMembers(client, worker, members);
    const projectId = await inviteDuringFirstLoad(client, worker, workerId);
    const other = await workerSession.newPage();
    await openInbox(other);
    await expect(other.getByText('읽지 않은 알림 1개')).toBeVisible();
    await worker.getByRole('button', { name: /강의실 예약 1호/ }).click();
    await expect(worker).toHaveURL(tradeWeb + '/invitations');
    await expect(worker.getByText('1호 예약 요청', { exact: true })).toBeVisible();
    await expect(worker.getByRole('link', { name: '강의실 예약 1호', exact: true })).toHaveAttribute(
      'href',
      '/projects/' + projectId,
    );
    await expect(other.getByText('읽지 않은 알림 0개')).toBeVisible();
    await expect(other.getByRole('link', { name: '알림, 읽지 않음 0개' })).toBeVisible();
    // 소켓이 열린 동안 쿠키가 사라지면 개별 읽음과 일괄 읽음 모두 거절되고 알림 내용도 사라져야 한다.
    await sendInvitation(client, workerId, 2);
    await worker.goto('/notifications');
    await expect(worker.getByText('읽지 않은 알림 1개')).toBeVisible();
    await expect(other.getByText('읽지 않은 알림 1개')).toBeVisible();
    await workerSession.clearCookies();
    await Promise.all([
      expectExpiredRead(worker, /강의실 예약 2호/, /^\/api\/v1\/notifications\/[^/]+\/read$/),
      expectExpiredRead(other, /^모두 읽음$/, /^\/api\/v1\/notifications\/read-all$/),
    ]);
  } finally {
    await workerSession.close();
  }
});

/** 실제 서버로 통신을 그대로 전달하고, 폴링에서 웹소켓으로 전환을 마친 연결의 양 끝을 기록한다. */
async function watchInboxConnections(page: Page) {
  const connections: WebSocketRoute[][] = [];
  // Socket.IO가 사용하는 Engine.IO의 전환 완료 패킷이다. 개발 서버의 화면 갱신용 연결은 제외한다.
  const upgradePacket = '5';
  await page.routeWebSocket(
    (url) => url.pathname === '/socket.io/',
    (browserSide) => {
      const serverSide = browserSide.connectToServer();
      browserSide.onMessage((message) => {
        serverSide.send(message);
        if (message === upgradePacket) connections.push([browserSide, serverSide]);
      });
    },
  );
  return connections;
}

// 수신자만 오프라인으로 전환한다. 새로고침 없이 누락된 의뢰를 한 번만 복구하고 이후 실시간 알림도 받아야 한다.
test('재접속하면 끊긴 동안 받은 의뢰 한 건을 복구하고 읽은 뒤 새 알림만 센다', async ({
  page: client,
  browser,
  baseURL,
}) => {
  expect(baseURL).toBe(tradeWeb);
  const worker = await browser.newPage({ baseURL });
  try {
    const workerId = await registerTradeMembers(client, worker, members);
    const connections = await watchInboxConnections(worker);
    await worker.goto('/notifications');
    await expect(worker.getByText('아직 알림이 없어요')).toBeVisible();
    await expect.poll(() => connections.length).toBe(1);
    const first = worker.getByRole('button', { name: /강의실 예약 1호/ });
    // 오프라인 전환만으로는 기존 로컬 웹소켓이 살아 있을 수 있어 양쪽 연결도 함께 닫는다.
    await worker.context().setOffline(true);
    await Promise.all(connections[0].map((side) => side.close()));
    await sendInvitation(client, workerId, 1);
    await expect(first).toHaveCount(0);
    await expect(worker.getByText('읽지 않은 알림 0개')).toBeVisible();

    // 놓친 알림은 서버에 저장된 목록에서 복구한다. 화면의 새 연결과 실제 목록 응답을 모두 기다린다.
    await Promise.all([
      worker.waitForResponse(
        (reply) => new URL(reply.url()).pathname === '/api/v1/notifications' && reply.ok(),
      ),
      worker.context().setOffline(false),
    ]);
    await expect.poll(() => connections.length).toBe(2);
    await expect(first).toHaveCount(1);
    await expect(worker.getByText('읽지 않은 알림 1개')).toBeVisible();
    await worker.getByRole('button', { name: '모두 읽음' }).click();
    await expect(worker.getByText('읽지 않은 알림 0개')).toBeVisible();

    // 두 번째 의뢰는 복구한 소켓으로 받아야 한다. 목록 재조회만으로는 새 알림 안내가 뜨지 않는다.
    await sendInvitation(client, workerId, 2);
    await expect(worker.getByText('새 알림이 도착했습니다.')).toBeVisible();
    await expect(worker.getByRole('button', { name: /읽지 않음.*강의실 예약 2호/ })).toHaveCount(1);
    await expect(first).toHaveCount(1);
    await expect(worker.getByRole('link', { name: '알림, 읽지 않음 1개' })).toBeVisible();
  } finally {
    await worker.close();
  }
});

// 양쪽 모두 추가 조회로 1호를 찾고 거절·취소·만료를 서로 다른 의뢰에서 확인한다.
test('의뢰 목록을 이어 읽고 두 회원이 거절·취소·만료 결과를 확인한다', async ({
  page: client,
  browser,
  baseURL,
}) => {
  expect(baseURL).toBe(tradeWeb);
  const worker = await browser.newPage({ baseURL, viewport: { width: 360, height: 800 } });
  try {
    const workerId = await registerTradeMembers(client, worker, members);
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
    const second = client.getByRole('listitem').filter({
      has: client.getByText('2호 예약 요청', { exact: true }),
    });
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
    await expect(worker.getByText('12호 예약 요청', { exact: true })).toBeVisible();
    await expect(worker.getByRole('button', { name: '의뢰 수락' })).toHaveCount(0);
    await expect(worker.getByText(/예산 300,000원/)).toHaveCount(0);
  } finally {
    await worker.close();
  }
});
