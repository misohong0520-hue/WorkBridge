/*
 * frontend/e2e/helpers는 여러 브라우저 검사에 필요한 공통 절차를 모은다.
 * 두 회원이 조건 조율부터 서명, 대금 보관, 검수와 후기까지 진행한다. 정산과 환불 검사에서 거래 내역을 함께 대조한다.
 */

import { expect, type Page } from '@playwright/test';

const sync = { timeout: 25_000 };

/** 이름이 비슷한 버튼을 잘못 선택하지 않도록 접근 가능한 이름이 정확히 일치하는 버튼을 찾는다. */
function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true });
}

/** 같은 제목의 공고가 있어도 이번 거래만 확인하도록 계약 번호가 정확히 일치하는 주문을 찾는다. */
export function ledgerEntry(page: Page, contractId: string) {
  return page.getByRole('article').filter({
    has: page.getByText('계약 ' + contractId, { exact: true }),
  });
}

/** 기간별 합계에서 항목별 금액 전체를 비교한다. 일부만 비교하면 350,000원도 0원 검사를 통과한다. */
export async function verifyLedgerTotals(page: Page, amounts: Record<string, string>) {
  const totals = page.getByRole('region', { name: '기간별 합계', exact: true });
  for (const [label, amount] of Object.entries(amounts)) {
    const value = totals.getByText(label, { exact: true }).locator('..').locator('dd');
    await expect(value).toBeVisible();
    await expect(value).toHaveText(amount);
  }
}

/** 입력받은 금액과 기간으로 조건을 제안해 상대방이 확인할 협상안을 만든다. */
async function makeOffer(page: Page, amount: number, duration: number) {
  await page.getByLabel('계약 금액 (원)').fill(String(amount));
  await page.getByLabel('작업 기간 (일)').fill(String(duration));
  await page.getByLabel('작업 범위').fill('로그인과 예약 목록 구현 및 인수 테스트');
  await button(page, '제안 보내기').click();
  await expect(page.getByText('상대방의 수락을 기다리고 있어요.', { exact: true })).toBeVisible(sync);
}

/** 실제 서명 대신 꺾은선을 그려 브라우저 캔버스의 PNG가 계약서까지 전달되는지 확인한다. */
async function drawTestSignature(page: Page) {
  await button(page, '자필 서명 추가').click();
  const pad = page.getByLabel('자필 서명란');
  await pad.scrollIntoViewIfNeeded();
  const area = await pad.boundingBox();
  if (!area) throw new Error('자필 서명란을 찾지 못했습니다.');
  await page.mouse.move(area.x + 25, area.y + 50);
  await page.mouse.down();
  await page.mouse.move(area.x + 55, area.y + 90, { steps: 8 });
  await page.mouse.move(area.x + 120, area.y + 25, { steps: 12 });
  await page.mouse.up();
}

/** 이름은 양측 모두 입력하고 자필 서명은 선택한 회원만 추가한다. */
async function sign(page: Page, name: string, handwritten = false) {
  await expect(page.getByRole('heading', { name: /업무 위탁 계약서/ })).toBeVisible(sync);
  await page.getByLabel('서명자 이름').fill(name);
  if (handwritten) await drawTestSignature(page);
  await page.getByRole('checkbox', { name: /전자서명에 동의합니다/ }).check();
  await button(page, '계약서 서명').click();
  await expect(page.getByText(name + ' 서명 완료', { exact: false })).toBeVisible(sync);
}

/** 해당 계약에 후기를 제출하고 같은 계약의 저장 응답과 화면에 표시된 내용을 확인한다. */
async function review(page: Page, contractId: string, comment: string) {
  await expect(page.getByRole('heading', { name: '거래 후기' })).toBeVisible(sync);
  await page.getByRole('radio', { name: '5점', exact: true }).check();
  await page.getByLabel('후기 내용').fill(comment);
  // 저장 버튼을 누르기 전에 대기를 시작해야 응답이 빨라도 놓치지 않는다.
  const path = '/api/v1/contracts/' + encodeURIComponent(contractId) + '/reviews';
  const response = page.waitForResponse(
    (reply) => new URL(reply.url()).pathname === path && reply.request().method() === 'POST',
  );
  await button(page, '리뷰 등록').click();
  const saved = await response;
  expect(saved.status(), saved.ok() ? undefined : await saved.text()).toBe(201);
  await expect(page.getByText(comment, { exact: true })).toBeVisible(sync);
  await expect(button(page, '리뷰 등록')).toHaveCount(0);
}

/** 프리랜서가 작성한 진행률과 메모가 의뢰인 화면에 보이고 검수와는 분리되는지 확인한다. */
async function verifyProgress(client: Page, freelancer: Page) {
  const percent = freelancer.getByLabel('진행률 (%)', { exact: true });
  const note = '예약 화면과 테스트 문서 정리를 마쳤어요.';
  await percent.fill('101');
  await freelancer.getByLabel('진행 메모').fill(note);
  await button(freelancer, '진행률 기록').click();
  await expect(freelancer.getByText('진행률은 0부터 100까지 정수로 입력해 주세요.')).toBeVisible();
  await percent.fill('100');
  await button(freelancer, '진행률 기록').click();
  await expect(client.getByText(note, { exact: true })).toBeVisible(sync);
  await expect(client.getByRole('progressbar', { name: '현재 작업 진행률' })).toHaveAttribute(
    'value',
    '100',
  );
  await expect(button(client, '검수 완료')).toHaveCount(0);
  await expect(button(freelancer, '결과물 제출')).toBeVisible();
}

/** 의뢰인의 수정 요청부터 두 번째 납품까지 진행해 최신 제출본을 대상으로 승인하는지 확인한다. */
async function verifyRevision(client: Page, freelancer: Page) {
  const reason = '예약 목록의 날짜별 필터를 보완해 주세요.';
  await button(client, '수정 요청').click();
  await client.getByLabel('수정 요청 사유').fill(reason);
  await button(client, '수정 요청 보내기').click();
  await expect(freelancer.getByText(reason, { exact: true })).toBeVisible(sync);
  await expect(button(client, '검수 완료')).toHaveCount(0);
  await freelancer.getByLabel('결과물 및 검수 안내').fill('날짜별 필터와 테스트 결과를 추가했습니다.');
  await freelancer.getByLabel('결과물 링크 (선택)').fill('https://example.org/revised');
  await button(freelancer, '수정본 제출').click();
  await expect(client.getByRole('heading', { name: '2차 제출본' })).toBeVisible(sync);
  const latest = client.getByRole('article').filter({ hasText: '2차 제출본' });
  await expect(latest.getByRole('link', { name: /결과물 열기/ })).toHaveAttribute(
    'href',
    'https://example.org/revised',
  );
  await client.getByText('이전 제출본 1건').click();
  await expect(client.getByText(reason, { exact: true })).toBeVisible();
  await expect(client.getByRole('link', { name: /결과물 열기/ })).toHaveCount(2);
}

/** 두 화면에서 제안과 재제안, 서명을 마치고 PDF 내려받기와 의뢰인의 결제 절차를 확인한다. */
export async function payContract(client: Page, freelancer: Page, contractId: string) {
  const path = '/contracts/' + encodeURIComponent(contractId);
  await client.goto(new URL(path, client.url()).href);
  await client.getByLabel('계약 금액 (원)').fill('99');
  await button(client, '제안 보내기').click();
  await expect(client.getByRole('alert').filter({ hasText: '100원 이상' })).toBeVisible();
  await makeOffer(client, 320_000, 12);
  await freelancer.goto(new URL(path, freelancer.url()).href);
  const message = '예약 목록 필터를 포함해 조건을 조율합니다.';
  await freelancer.getByLabel('메시지', { exact: true }).fill(message);
  await button(freelancer, '메시지 보내기').click();
  const received = client.getByText(message, { exact: true });
  await expect(received).toBeVisible(sync);
  await received.scrollIntoViewIfNeeded();
  await button(freelancer, '조건 변경 제안').click();
  await makeOffer(freelancer, 350_000, 14);
  await expect(client.getByText('350,000원 · 14일', { exact: true })).toBeVisible(sync);
  await button(client, '제안 수락').click();
  // 수락과 서명은 별개의 단계다. 의뢰인 서명만으로는 결제할 수 없고 상대방도 같은 조건에 서명해야 한다.
  await sign(client, '의뢰테스터', true);
  await expect(client.getByRole('link', { name: '결제하기' })).toHaveCount(0);
  await sign(freelancer, '개발테스터');
  const checkout = client.getByRole('link', { name: '결제하기' });
  await expect(checkout).toBeVisible(sync);
  // 클릭과 동시에 파일이 내려올 수 있으므로 다운로드 이벤트를 먼저 구독하고 클릭한 뒤 결과를 기다린다.
  const download = client.waitForEvent('download');
  await client.getByRole('link', { name: '계약서 PDF 다운로드' }).click();
  const signed = await download;
  expect(signed.suggestedFilename()).toMatch(/\.pdf$/);
  expect(await signed.failure()).toBeNull();
  // 이름만 입력한 프리랜서와 달리 의뢰인의 그림 한 장만 PDF 안에 있어야 한다.
  const pdf = await (await signed.createReadStream()).toArray();
  expect(
    Buffer.concat(pdf)
      .toString('latin1')
      .match(/\/Subtype\s*\/Image\b/g),
  ).toHaveLength(1);
  await checkout.click();
  await expect(client).toHaveURL(path + '/payment');
  await button(client, '결제 요청').click();
  await expect(client.getByText('결제 승인', { exact: true })).toBeVisible(sync);
  await expect(client.getByText('350,000원 · 바로 결제', { exact: true })).toBeVisible(sync);
  await client.getByRole('link', { name: '계약 확인하기' }).click();
  await expect(client).toHaveURL(path);
}

/** 대금 보관 후 진행률 기록, 납품과 수정, 검수와 정산, 상호 평가를 한 계약에서 이어서 검사한다. */
export async function verifyCommerce(client: Page, freelancer: Page, contractId: string) {
  await payContract(client, freelancer, contractId);
  const delivery = freelancer.getByLabel('결과물 및 검수 안내');
  await expect(delivery).toBeVisible(sync);
  await verifyProgress(client, freelancer);
  await delivery.fill('결과 화면과 테스트 문서를 전달합니다.');
  await freelancer.getByLabel('결과물 링크 (선택)').fill('https://example.org/demo');
  await button(freelancer, '결과물 제출').click();
  await expect(client.getByRole('link', { name: /결과물 열기/ })).toHaveAttribute(
    'href',
    'https://example.org/demo',
    sync,
  );
  await verifyRevision(client, freelancer);
  await button(client, '검수 완료').click();
  await expect(client.getByRole('dialog')).toContainText('2차 제출본을 승인하면');
  await button(client, '승인 및 정산').click();
  for (const page of [client, freelancer]) {
    await expect(page.getByText('순지급액 315,000원', { exact: true })).toBeVisible(sync);
    await expect(
      page.getByText('총액 350,000원 · 수수료 10% (35,000원)', { exact: true }),
    ).toBeVisible();
  }
  const first = '합의한 일정에 맞춰 작업해 주셨어요.';
  const second = '검수 내용이 명확해 협업하기 좋았습니다.';
  await review(client, contractId, first);
  await freelancer.getByRole('checkbox', { name: '신속한 피드백' }).check();
  await review(freelancer, contractId, second);
  await expect(client.getByText('신속한 피드백', { exact: true })).toBeVisible(sync);
  await expect(freelancer.getByText(first, { exact: true })).toBeVisible(sync);
  await expect(client.getByText(second, { exact: true })).toBeVisible(sync);
  // 의뢰인은 합의한 35만 원 전액을 지출하고 프리랜서는 수수료 3만 5천 원을 뺀 금액만 수입으로 본다.
  await client.goto('/me/payments');
  await freelancer.goto('/me/earnings');
  for (const page of [client, freelancer]) {
    await expect(ledgerEntry(page, contractId).getByText('정산 완료', { exact: true })).toBeVisible();
  }
  await verifyLedgerTotals(client, { 순지출: '350,000원' });
  await verifyLedgerTotals(freelancer, {
    '정산 총액': '350,000원',
    수수료: '35,000원',
    순지급액: '315,000원',
  });
}
