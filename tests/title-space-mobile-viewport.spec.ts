import { expect, test, type Locator } from '@playwright/test';
import { signInDemo, actor, editState } from './session';
const capture = process.env.STOCKDROP_CAPTURE_DIR;
async function metrics(title: Locator) { return title.evaluate(el => { const s = getComputedStyle(el), r = el.getBoundingClientRect(); return { size: s.fontSize, weight: s.fontWeight, line: s.lineHeight, x: r.x, y: r.y, height: r.height }; }); }
for (const width of [320, 360, 390, 430]) for (const role of ['buyer', 'seller']) test(`${width} ${role}: 제목 정렬과 홈 하단 여백`, async ({ page }, info) => {
 await page.setViewportSize({ width, height: 844 }); await signInDemo(page); await actor(page, role);
 await page.getByRole('navigation', { name: '하단 메뉴' }).getByRole('link', { name: '주문', exact: true }).click(); await page.evaluate(() => document.fonts.ready);
 const order = await metrics(page.getByRole('heading', { name: '주문 / 배송', exact: true }));
 if (capture && width === 390 && role === 'seller') await page.screenshot({ path: `${capture}/5차_${info.project.name}_주문배송.png` });
 await page.getByRole('navigation', { name: '하단 메뉴' }).getByRole('link', { name: '마이', exact: true }).click();
 const myTitle = page.getByRole('heading', { name: role === 'seller' ? '마이페이지' : '구매자 마이페이지', exact: true }); await expect(myTitle).toBeVisible(); await page.evaluate(() => document.fonts.ready);
 const my = await metrics(myTitle);
 for (const key of ['size', 'weight', 'line'] as const) expect(my[key]).toBe(order[key]);
 for (const key of ['x', 'y', 'height'] as const) expect(Math.abs(my[key] - order[key])).toBeLessThanOrEqual(1);
 if (capture && width === 390) await page.screenshot({ path: `${capture}/5차_${info.project.name}_${role}_마이페이지.png` });
 await page.goto('/#/');
 await editState(page, s => { const p = s.products.find((p: any) => p.published); for (let i = 0; i < 17; i++) s.products.push({ ...p, id: `spacing-${i}` }); });
 const pager = page.getByRole('navigation', { name: '상품 페이지', exact: true }); await expect(pager).toBeVisible();
 await page.evaluate(() => document.fonts.ready);
 await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
 const row = (await pager.boundingBox())!;
 if (role === 'seller') {
 const fab = (await page.getByRole('link', { name: '판매 등록', exact: true }).boundingBox())!;
 const gap = fab.y - (row.y + row.height); console.log('MEASURE', info.project.name, width, role, JSON.stringify({ my, order, gap, row, fab }));
 expect(gap).toBeGreaterThanOrEqual(11);
 for (const button of await pager.getByRole('button').all()) { const b = (await button.boundingBox())!; expect(b.y + b.height).toBeLessThanOrEqual(fab.y - 11); }
 } else { await expect(page.locator('.home-sell-fab')).toHaveCount(0); console.log('MEASURE', info.project.name, width, role, JSON.stringify({ my, order, row })); }
 if (capture && width === 390) await page.screenshot({ path: `${capture}/5차_${info.project.name}_${role}_홈맨아래.png` });
});
