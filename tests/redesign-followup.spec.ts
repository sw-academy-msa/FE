import { test, expect, type Page, type TestInfo } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';
import { actor, editState, signInDemo } from './session';

test.use({ viewport: { width: 390, height: 844 } });
async function capture(page: Page, info: TestInfo, name: string) {
  const folder = process.env.REDESIGN_SCREENSHOTS;
  if (folder) fs.mkdirSync(folder, { recursive: true });
  await page.screenshot({ path: folder ? path.join(folder, `${name}.png`) : info.outputPath(`${name}.png`) });
}
async function pinned(page: Page) {
  const header = page.locator('.page-header').first();
  await expect(header).toBeVisible();
  await expect(page.locator('main')).toHaveCSS('padding-top', '0px');
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect.poll(async () => {
    const y = await page.evaluate(() => scrollY);
    const box = await header.boundingBox();
    return !y || !!box && Math.abs(box.y) < 1;
  }).toBe(true);
  await expect(header).toHaveCSS('background-color', 'rgb(255, 255, 255)');
}

test('홈 머리와 판매 등록 버튼은 스크롤해도 메뉴 위에 남는다', async ({ page }, info) => {
  await signInDemo(page);
  await expect(page.getByRole('link', { name: '판매 등록', exact: true })).toHaveCount(0);
  await capture(page, info, 'home-buyer'); await pinned(page); await capture(page, info, 'home-buyer-scrolled');
  await actor(page, 'seller'); await page.goto('/#/');
  const fab = page.getByRole('link', { name: '판매 등록', exact: true });
  const nav = page.getByRole('navigation', { name: '하단 메뉴' }).locator('.tab-bar');
  await expect(fab).toHaveAttribute('href', '#/seller/new');
  const before = (await fab.boundingBox())!;
  await capture(page, info, 'home-seller'); await pinned(page);
  const after = (await fab.boundingBox())!, menu = (await nav.boundingBox())!;
  expect(Math.abs(after.y - before.y)).toBeLessThan(1);
  expect(menu.y - after.y - after.height).toBeCloseTo(12, 0);
  expect(after.x + after.width).toBeLessThanOrEqual(374);
  await capture(page, info, 'home-seller-scrolled');
  await page.setViewportSize({ width: 1200, height: 844 });
  const wide = (await fab.boundingBox())!;
  expect(wide.x + wide.width).toBeCloseTo(779, 0);
});

test('상품 상세 머리와 구매 버튼 및 옵션 시트가 함께 동작한다', async ({ page }, info) => {
  await signInDemo(page);
  await page.getByTestId('home-products').locator('a[href="#/product/ecobag"]').click();
  await expect(page).toHaveURL(/product\/ecobag/);
  await capture(page, info, 'product'); await pinned(page); await capture(page, info, 'product-scrolled');
  const buy = page.getByRole('button', { name: /남은.*선착순 구매하기/ });
  await expect(buy).toBeVisible(); await buy.click();
  await expect(page.getByRole('dialog', { name: '옵션 선택' })).toBeVisible();
  await capture(page, info, 'product-options-sheet');
});

test('판매 등록 다섯 단계의 제목과 진행 막대가 함께 고정된다', async ({ page }, info) => {
  await signInDemo(page); await actor(page, 'seller');
  for (let step = 1; step <= 5; step++) {
    await page.goto(`/#/seller/new?step=${step}`);
    const group = page.getByRole('group', { name: new RegExp(`판매 등록 ${step}/5단계`) });
    await expect(group).toBeVisible();
    await capture(page, info, `wizard-${step}`); await pinned(page);
    const box = (await group.boundingBox())!, head = (await page.locator('.page-header').boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(head.y);
    expect(box.y + box.height).toBeLessThanOrEqual(head.y + head.height);
    await capture(page, info, `wizard-${step}-scrolled`);
  }
});

test('마이와 주문 및 알림 머리가 고정되고 판매자 하위 화면도 유지된다', async ({ page }, info) => {
  await signInDemo(page);
  for (const [route, name] of [['/my', 'my'], ['/orders', 'orders'], ['/notifications', 'notifications']]) {
    await page.goto(`/#${route}`); await capture(page, info, name);
    await pinned(page); await capture(page, info, `${name}-scrolled`);
  }
  await actor(page, 'seller'); await page.goto('/#/my/selling');
  await expect(page.getByText('판매 상품 관리', { exact: true })).toBeVisible();
  await pinned(page); await capture(page, info, 'seller-my-section-scrolled');
});

test('홈 빈 결과는 안내만 남기고 필터 초기화 버튼을 그리지 않는다', async ({ page }) => {
  await signInDemo(page);
  await editState(page, s => { s.products = []; });
  for (const state of ['판매 중', '마감 임박', '판매 예정', '판매 종료']) {
    await page.getByRole('group', { name: '판매 상태' }).getByRole('button', { name: state, exact: true }).click();
    await expect(page.getByText('검색 결과가 없어요')).toBeVisible();
    await expect(page.getByRole('button', { name: '필터 초기화' })).toHaveCount(0);
  }
  await page.getByLabel('상품 검색').fill('없는 상품');
  await expect(page.getByText('검색 결과가 없어요')).toBeVisible();
  await expect(page.getByRole('button', { name: '필터 초기화' })).toHaveCount(0);
});
