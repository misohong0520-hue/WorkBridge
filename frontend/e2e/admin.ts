/*
 * frontend/e2e는 사용자의 화면 조작과 서버 응답을 Playwright로 함께 검증한다.
 * 관리자 화면 검사를 위한 권한을 준비하고 한 거래에서 환불, 신고와 회원 처리 기록을 따라간다.
 */

import { expect, type Page } from '@playwright/test';
import pg from 'pg';

/** 방금 가입한 브라우저 검사 계정에만 유효 기간이 짧은 권한을 부여한다. 검증이 끝나면 부여한 권한을 정리한다. */
export async function withTestPermissions(email: string, verify: () => Promise<void>) {
  if (!/^[-\da-f]{36}@workbridge\.test$/.test(email))
    throw Error('로컬 테스트 계정만 사용할 수 있습니다.');
  const { tradeDatabaseUrl } = await import('../../backend/tests/trade-database.js');
  const client = new pg.Client({ connectionString: tradeDatabaseUrl('owner') });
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

/** 계약과 신고를 식별해 당사자 화면의 요청이 관리자 목록과 처리 결과에 반영되는지 대조한다. */
export async function verifyAdmin({ operator, client, freelancer, title, id }: Roles) {
  const response = await client.request.get('http://localhost:4101/api/v1/contracts/' + id);
  expect(response.status()).toBe(200);
  const { freelancerId } = await response.json();
  await client.goto('/me/payments');
  await client.getByText('전액 환불 요청', { exact: true }).click();
  await client.getByLabel('사유').fill('환불 거래 테스트');
  await client.getByRole('button', { name: '전액 환불 요청 확인' }).click();
  await expect(client.getByRole('article').getByText('환불 처리 중')).toBeVisible();
  await operator.goto('/admin/settlements');
  await operator.getByLabel('계약 번호').fill(id);
  await operator.getByRole('button', { name: '조회', exact: true }).click();
  const payment = operator.getByRole('article').filter({ hasText: title });
  await payment.getByText('전액 환불 처리', { exact: true }).click();
  await payment.getByRole('button', { name: '전액 환불 처리 확인' }).click();
  await expect(payment.getByText('환불 완료', { exact: true })).toBeVisible();
  await expect(payment.getByText('처리 이력 1건')).toBeVisible();
  await freelancer.goto('/me/earnings');
  await expect(freelancer.getByRole('article').getByText('환불 완료', { exact: true })).toBeVisible();
  await expect(freelancer.getByText('순지급액', { exact: true }).locator('..')).toContainText('0원');
  await client.reload();
  await expect(client.getByText('순지출', { exact: true }).locator('..')).toContainText('0원');
  await operator.goto('/admin');
  await expect(operator.getByRole('heading', { name: '결제와 정산' })).toBeVisible();
  await client.goto('/freelancers/' + freelancerId);
  await client.getByText('회원 신고', { exact: true }).click();
  const issue = '모의 거래 신고 검증 ' + id;
  await client.getByLabel('신고 사유').fill(issue);
  await client.getByRole('button', { name: '신고 접수' }).click();
  await expect(client.getByText('신고가 접수됐습니다.', { exact: false })).toBeVisible();
  await operator.goto('/admin/reports');
  const report = operator.getByRole('article').filter({ hasText: issue });
  for (const action of ['검토 시작', '기각', '종결']) {
    const next = report.getByRole('button', { name: action, exact: true });
    await expect(next).toBeVisible();
    await report.getByRole('textbox').fill('거래 신고 테스트 ' + action);
    await next.click();
    await expect(next).toHaveCount(0);
  }
  await client.goto('/me/reports');
  await expect(client.getByRole('article').filter({ hasText: issue })).toContainText(
    '거래 신고 테스트 기각',
  );
  await operator.goto('/admin/members');
  await operator.getByLabel('회원 검색').fill(freelancerId);
  await operator.getByRole('button', { name: '검색', exact: true }).click();
  const member = operator.getByRole('article').filter({ hasText: freelancerId });
  for (const action of ['이용 제한', '제한 해제']) {
    const next = member.getByRole('button', { name: action, exact: true });
    await expect(next).toBeVisible();
    await member.getByRole('textbox').fill('테스트 계정 ' + action);
    await next.click();
    await expect(next).toHaveCount(0);
  }
  await expect(member.getByText('이용 중', { exact: true })).toBeVisible();
}
