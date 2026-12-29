/*
 * frontend/e2e/helpers는 여러 브라우저 검사에 필요한 공통 절차를 모은다.
 * 임시 담당자 권한으로 환불과 추가 08의 신고·회원 관리를 검증하고 당사자 화면에 반영되는 결과를 대조한다.
 */

import { expect, type Locator, type Page } from '@playwright/test';
import pg from 'pg';

import { expectNoHorizontalScroll } from './browser';
import { ledgerEntry, verifyLedgerTotals } from './commerce';
import { getTradeDatabaseUrl } from './trade-setup';

/** 방금 가입한 브라우저 검사 계정에만 유효 기간이 짧은 권한을 부여한다. 검증이 끝나면 부여한 권한을 정리한다. */
export async function withTestPermissions(email: string, verify: () => Promise<void>) {
  if (!/^[-\da-f]{36}@workbridge\.test$/.test(email))
    throw Error('로컬 테스트 계정만 사용할 수 있습니다.');
  const client = new pg.Client({ connectionString: await getTradeDatabaseUrl('owner') });
  await client.connect();
  try {
    // 가입한 지 90초 이내인 계정에 권한 종류별로 한 행씩 만든다. 각 권한은 4분 뒤 만료된다.
    const grant = await client.query(
      `INSERT INTO admin_grants(user_id,permission,expires_at)
     SELECT id,permission,now()+interval '4 minutes' FROM users CROSS JOIN unnest(enum_range(NULL::"AdminPermission")) permission
     WHERE email=$1 AND created_at>=now()-interval '90 seconds' RETURNING user_id`,
      [email],
    );
    try {
      expect(grant.rowCount).toBe(5);
      // 호출자가 넘긴 화면 검사를 권한이 있는 동안 실행한다. 검사가 중간에 실패해도 finally에서 권한을 지운다.
      await verify();
    } finally {
      if (grant.rows.length)
        await client.query('DELETE FROM admin_grants WHERE user_id=$1', [grant.rows[0].user_id]);
    }
  } finally {
    await client.end();
  }
}

type Roles = { operator: Page; client: Page; freelancer: Page; title: string; id: string };

/** 같은 계약에 전액 환불이 기록되고, 두 회원 모두 보관액이나 실제 지출·수익이 남지 않았는지 확인한다. */
async function verifyRefundTotals(client: Page, freelancer: Page, id: string) {
  await freelancer.goto('/me/earnings');
  await client.goto('/me/payments');
  for (const page of [client, freelancer]) {
    await expect(ledgerEntry(page, id).getByText('환불 완료', { exact: true })).toBeVisible();
    await verifyLedgerTotals(page, { '정산 대기': '0원', 환불액: '350,000원' });
  }
  await verifyLedgerTotals(freelancer, { 수수료: '0원', 순지급액: '0원' });
  await verifyLedgerTotals(client, { 승인액: '350,000원', 순지출: '0원' });
}

/** 의뢰인의 환불 요청 전후로 결제 화면을 확인하고 담당자가 처리한 결과를 양측 거래 내역에서 대조한다. */
async function verifyRefund({ operator, client, freelancer, title, id }: Roles) {
  await client.goto('/me/payments');
  const order = ledgerEntry(client, id);
  await order.getByText('전액 환불 요청', { exact: true }).click();
  await order.getByLabel('사유').fill('환불 거래 테스트');
  await order.getByRole('button', { name: '전액 환불 요청 확인' }).click();
  await expect(order.getByText('환불 처리 중', { exact: true })).toBeVisible();
  await verifyLedgerTotals(client, { '정산 대기': '350,000원', 환불액: '0원', 순지출: '350,000원' });
  // 이전 결제 주소로 돌아와도 다시 결제할 수 없고, 담당자가 처리하면 열린 화면에 결과가 반영된다.
  await client.goto('/contracts/' + id + '/payment');
  await expect(client.getByText('환불 처리 중', { exact: true })).toBeVisible();
  await expect(client.getByRole('button', { name: '결제 요청' })).toHaveCount(0);
  await operator.goto('/admin/settlements');
  await operator.getByLabel('계약 번호').fill(id);
  await operator.getByRole('button', { name: '조회', exact: true }).click();
  const payment = ledgerEntry(operator, id);
  await expect(payment.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await payment.getByText('전액 환불 처리', { exact: true }).click();
  await payment.getByRole('button', { name: '전액 환불 처리 확인' }).click();
  await expect(payment.getByText('환불 완료', { exact: true })).toBeVisible();
  await expect(payment.getByText('처리 이력 1건')).toBeVisible();
  await expect(client.getByText('환불 완료', { exact: true })).toBeVisible({ timeout: 30000 });
  await expect(client.getByRole('button', { name: '결제 요청' })).toHaveCount(0);
  await verifyRefundTotals(client, freelancer, id);
  await operator.goto('/admin');
  await expect(operator.getByRole('heading', { name: '결제와 정산' })).toBeVisible();
}

const reviewNote = '담당자 내부 검토 기록';
const decision = '거래 신고 테스트 기각';
const closingNote = '담당자 내부 종결 기록';

/** 각 단계의 목록에서 신고를 처리하면 이전 상태에서 사라지고, 종결 후에는 모든 사유가 이력에 남아야 한다. */
async function verifyReportQueue(operator: Page, client: Page, issue: string) {
  await operator.goto('/admin/reports');
  const status = operator.getByLabel('신고 상태 선택');
  const report = operator.getByRole('article').filter({ hasText: issue });
  for (const [filter, action, reason] of [
    ['RECEIVED', '검토 시작', reviewNote],
    ['REVIEWING', '기각', decision],
    ['DISMISSED', '종결', closingNote],
  ]) {
    await status.selectOption(filter);
    const next = report.getByRole('button', { name: action, exact: true });
    await expect(next).toBeVisible();
    await report.getByRole('textbox').fill(reason);
    await next.click();
    await expect(report).toHaveCount(0);
    // 기각 결정을 내리기 전에도 검토 메모가 신고자의 처리 결과로 노출되면 안 된다.
    if (filter === 'RECEIVED') {
      await client.goto('/me/reports');
      const pending = client.getByRole('article').filter({ hasText: issue });
      await expect(pending).toContainText('검토 중');
      await expect(pending).not.toContainText(reviewNote);
    }
  }
  await status.selectOption('CLOSED');
  await expect(report.getByText('종결', { exact: true })).toBeVisible();
  await expect(operator).toHaveURL(/CLOSED/);
  await operator.reload();
  await expect(status).toHaveValue('CLOSED');
  await report.getByRole('button', { name: '처리 이력 보기' }).click();
  // 공개 결과에도 기각 사유가 표시되므로 펼친 이력 안에서만 세 단계의 사유를 대조한다.
  const history = report.getByRole('list', { name: '최근 처리 이력' });
  await expect(history.getByRole('listitem')).toHaveCount(3);
  for (const reason of [reviewNote, decision, closingNote]) await expect(history).toContainText(reason);
  await expectNoHorizontalScroll(operator);
}

/** 필터에 맞는 목록을 받을 때까지 기다려 로딩 중 일시적으로 비어 있는 화면을 검색 결과로 오인하지 않게 한다. */
async function filterMyReports(client: Page, status: string) {
  const response = client.waitForResponse((reply) => {
    const url = new URL(reply.url());
    return (
      reply.request().method() === 'GET' &&
      url.pathname === '/api/v1/me/reports' &&
      url.searchParams.get('status') === status
    );
  });
  await client.getByLabel('신고 상태 선택').selectOption(status);
  const reports = await response;
  expect(reports.status()).toBe(200);
  return reports.text();
}

/** 신고자는 종결된 건의 공개 결과만 확인한다. 서버가 내려준 목록에도 내부 사유가 포함되면 안 된다. */
async function verifyMyReports(client: Page, issue: string) {
  await client.goto('/me/reports');
  const report = client.getByRole('article').filter({ hasText: issue });
  await expect(report).toContainText(decision);
  expect(await filterMyReports(client, 'RECEIVED')).not.toContain(issue);
  await expect(report).toHaveCount(0);
  const contents = await filterMyReports(client, 'CLOSED');
  expect(contents).toContain(issue);
  await expect(report).toContainText(decision);
  for (const internal of [reviewNote, closingNote]) {
    expect(contents).not.toContain(internal);
    await expect(report).not.toContainText(internal);
  }
  await expect(report.getByRole('button', { name: '처리 이력 보기' })).toHaveCount(0);
}

/** 회원 상태 변경은 확인 창에서 확정한다. 완료하면 현재 이용 상태에 해당하지 않아 목록에서 빠진다. */
async function changeRestriction(operator: Page, member: Locator, memberId: string, action: string) {
  const reason = '테스트 계정 ' + action;
  const submit = member.getByRole('button', { name: action, exact: true });
  await member.getByRole('textbox').fill(reason);
  await submit.click();
  const dialog = operator.getByRole('dialog');
  await expect(dialog).toContainText(memberId);
  await expect(dialog).toContainText(reason);
  // 취소했을 때 대상의 상태와 입력한 사유가 유지되는지 확인한 뒤 다시 연다.
  await dialog.getByRole('button', { name: '취소' }).click();
  await expect(dialog).toBeHidden();
  await expect(member.getByRole('textbox')).toHaveValue(reason);
  await submit.click();
  await dialog.getByRole('button', { name: action + ' 확인', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(member).toHaveCount(0);
}

/** 대상 회원이 수익 화면을 보고 있는 동안 이용을 제한한다. 직접 새로고침하지 않아도 연결과 로그인이 끝나야 한다. */
async function verifySessionEnd(operator: Page, member: Locator, freelancer: Page, memberId: string) {
  // 새 화면에서 연 실시간 연결만 관찰해 이전 페이지가 닫힐 때의 연결 종료와 구분한다.
  const [socket] = await Promise.all([
    freelancer.waitForEvent(
      'websocket',
      (connection) => new URL(connection.url()).pathname === '/socket.io/',
    ),
    freelancer.reload(),
  ]);
  await expect(freelancer.getByRole('article').getByText('환불 완료', { exact: true })).toBeVisible();
  expect(socket.isClosed()).toBe(false);
  await Promise.all([
    socket.waitForEvent('close'),
    freelancer.waitForResponse(
      (reply) => new URL(reply.url()).pathname === '/api/v1/me' && reply.status() === 401,
    ),
    changeRestriction(operator, member, memberId, '이용 제한'),
  ]);
  await expect(freelancer.getByRole('heading', { name: '로그인이 필요합니다' })).toBeVisible();
  await expect(freelancer.getByRole('article')).toHaveCount(0);
}

/** 계약 상대의 회원 번호와 이용 상태를 함께 검색해 제한·해제 전후의 목록, 주소 복원과 처리 이력을 대조한다. */
async function verifyMember(operator: Page, freelancer: Page, freelancerId: string) {
  await operator.goto('/admin/members');
  const search = operator.getByLabel('회원 검색');
  const status = operator.getByLabel('이용 상태 선택');
  const submit = operator.getByRole('button', { name: '검색', exact: true });
  const member = operator.getByRole('article').filter({ hasText: freelancerId });
  await search.fill(freelancerId);
  await status.selectOption('ACTIVE');
  await submit.click();
  await expect(operator).toHaveURL(/ACTIVE/);
  await verifySessionEnd(operator, member, freelancer, freelancerId);
  await status.selectOption('RESTRICTED');
  await submit.click();
  await expect(member.getByText('이용 제한 중', { exact: true })).toBeVisible();
  await expect(operator).toHaveURL(/RESTRICTED/);
  await operator.reload();
  await expect(status).toHaveValue('RESTRICTED');
  await expect(search).toHaveValue(freelancerId);
  await changeRestriction(operator, member, freelancerId, '제한 해제');
  // 해제는 재로그인만 허용한다. 폐기한 로그인으로 다시 수익을 조회할 수 없어야 한다.
  expect((await freelancer.request.get('http://localhost:4101/api/v1/me/earnings')).status()).toBe(401);
  await status.selectOption('ACTIVE');
  await submit.click();
  await expect(member.getByText('이용 중', { exact: true })).toBeVisible();
  await member.getByRole('button', { name: '처리 이력 보기' }).click();
  await expect(member.getByRole('listitem')).toHaveCount(2);
  await expect(member).toContainText('테스트 계정 이용 제한');
  await expect(member).toContainText('테스트 계정 제한 해제');
  await expectNoHorizontalScroll(operator);
}

/** 같은 거래의 의뢰인과 프리랜서를 이용해 환불부터 신고 접수, 담당자 처리와 회원 관리까지 이어서 확인한다. */
export async function verifyAdmin(roles: Roles) {
  const { operator, client, id } = roles;
  const response = await client.request.get('http://localhost:4101/api/v1/contracts/' + id);
  expect(response.status()).toBe(200);
  const { freelancerId } = await response.json();
  await verifyRefund(roles);
  await client.goto('/freelancers/' + freelancerId);
  await client.getByText('회원 신고', { exact: true }).click();
  const issue = '모의 거래 신고 검증 ' + id;
  await client.getByLabel('신고 사유').fill(issue);
  await client.getByRole('button', { name: '신고 접수' }).click();
  await expect(client.getByText('신고가 접수됐습니다.', { exact: false })).toBeVisible();
  // 같은 사람의 프로필을 다시 열어 중복 접수 시에도 내 신고 내역으로 이동할 수 있는지 확인한다.
  await client.reload();
  await client.getByText('회원 신고', { exact: true }).click();
  await client.getByLabel('신고 사유').fill('같은 회원에 대한 중복 신고');
  await client.getByRole('button', { name: '신고 접수' }).click();
  await expect(client.getByText('이 회원에 대한 신고가 이미 접수되어 있습니다.')).toBeVisible();
  await client.getByRole('link', { name: '처리 내역 보기' }).click();
  await expect(client.getByRole('article').filter({ hasText: issue })).toHaveCount(1);
  await operator.setViewportSize({ width: 360, height: 800 });
  await verifyReportQueue(operator, client, issue);
  await verifyMyReports(client, issue);
  await verifyMember(operator, roles.freelancer, freelancerId);
}
