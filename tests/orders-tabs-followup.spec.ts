import { test, expect } from '@playwright/test';
import path from 'node:path';
import { actor, editState, signInDemo } from './session';

test.use({ viewport: { width: 390, height: 844 } });
test('판매자 내 구매 설명은 쿠폰을 포함하고 한 줄에 보인다', async ({ page }, info) => {
  await signInDemo(page); await actor(page, 'seller'); await page.goto('/#/my');
  const desc = page.getByText('주문·배송, 배송지, 쿠폰, 문의', { exact: true });
  await expect(desc).toBeVisible();
  expect(await desc.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().height <= 18)).toBe(true);
  await page.screenshot({ path: process.env.SECOND_SCREENSHOTS ? path.join(process.env.SECOND_SCREENSHOTS, '2차_내구매.png') : info.outputPath('my-purchases.png') });
});
for (const seller of [false, true]) test(`${seller ? '판매자' : '구매자'} 주문 상태 탭은 머리와 함께 고정되고 필터가 동작한다`, async ({ page }, info) => {
  await signInDemo(page);
  if (seller) await actor(page, 'seller');
  await editState(page, (s, seller) => {
    const order = s.orders.find((o: any) => seller ? o.sellerId === 'seller' : o.userId === 'buyer');
    if (!order) throw new Error('목업 주문이 없습니다');
    s.orders = Array.from({ length: 12 }, (_, i) => ({ ...order, id: `sticky-order-${i}`, status: i === 11 ? 'shipping' : 'preparing' }));
  }, seller);
  await page.goto(seller ? '/#/seller/orders' : '/#/orders');
  const tabs = page.getByRole('group', { name: seller ? '판매자 주문 상태' : '주문 상태', exact: true });
  const header = page.locator('.page-header');
  await expect(tabs).toBeVisible();
  const before = (await tabs.boundingBox())!;
  await page.evaluate(() => scrollTo(0, 600));
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
  await expect.poll(async () => Math.abs((await tabs.boundingBox())!.y - before.y)).toBeLessThan(1);
  expect((await tabs.boundingBox())!.y + before.height).toBeLessThanOrEqual((await header.boundingBox())!.height + 1);
  await page.screenshot({ path: process.env.SECOND_SCREENSHOTS ? path.join(process.env.SECOND_SCREENSHOTS, `2차_${seller ? '판매자주문' : '주문배송'}_스크롤.png`) : info.outputPath('orders-scrolled.png') });
  await tabs.getByRole('button', { name: '배송중', exact: true }).click();
  await expect(page.locator(`a[href^="#/${seller ? 'seller/orders' : 'orders'}/sticky-order-"]`)).toHaveCount(1);
});
