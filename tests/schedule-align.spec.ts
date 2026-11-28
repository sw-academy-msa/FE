import { test, expect } from '@playwright/test';
import path from 'node:path';
import { actor, editState, signInDemo } from './session';

for (const width of [320, 360, 390, 430]) test(`schedule alignment ${width}`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 844 });
  await page.clock.setFixedTime(new Date('2030-01-02T10:02:30'));
  await signInDemo(page); await actor(page, 'seller');
  for (const edit of [false, true]) {
    if (edit) await editState(page, s => { delete s.drafts.seller; const p = s.products.find((p: any) => p.sellerId === 'seller'); p.id = 'schedule-align'; p.reviewStatus = 'REJECTED'; p.startsAt = new Date('2030-01-03T12:30').getTime(); });
    await page.goto(`/#/seller/new?${edit ? 'edit=schedule-align&' : ''}step=3`);
    await page.getByLabel('판매 날짜').fill('2030-01-03');
    await page.evaluate(() => document.fonts.ready);
    const row = page.locator('.sale-schedule-row');
    await expect(row).toBeVisible();
    const boxes = await row.locator('.sale-schedule-control').evaluateAll(els => els.map(el => {
      const r = el.getBoundingClientRect();
      return { top: r.top, height: r.height, left: r.left, right: r.right, clipped: el.scrollWidth > el.clientWidth };
    }));
    expect(boxes.length).toBe(process.env.VITE_QUICK_SCHEDULE === 'true' ? 2 : 3);
    for (const b of boxes) { expect(Math.abs(b.top - boxes[0].top)).toBeLessThanOrEqual(1); expect(b.height).toBe(48); expect(b.clipped).toBe(false); }
    const gaps = boxes.slice(1).map((b, i) => b.left - boxes[i].right);
    for (const gap of gaps) expect(Math.abs(gap - 8)).toBeLessThanOrEqual(1);
    console.log(JSON.stringify({ browser: info.project.name, width, edit, boxes, gaps }));
    await expect(page.locator('body')).toHaveJSProperty('scrollWidth', width);
    if (width === 390) await page.screenshot({ path: path.join(process.env.ALIGN_SCREENSHOTS || info.outputDir, `4차_${info.project.name}_${edit ? '일정수정' : '일정전체'}${process.env.VITE_QUICK_SCHEDULE === 'true' ? '_빠른모드' : ''}.png`), fullPage: true });
  }
});

test('home footer notice removed', async ({ page }, info) => {
  await signInDemo(page);
  await expect(page.getByText('미판매 새 상품만 판매합니다. 중고·전시·하자 상품은 제외돼요.')).toHaveCount(0);
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await page.evaluate(async () => { await document.fonts.ready; await Promise.all(Array.from(document.images).filter(img => { const r = img.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }).map(img => img.decode().catch(() => {}))); });
  await page.screenshot({ path: path.join(process.env.ALIGN_SCREENSHOTS || info.outputDir, `4차_${info.project.name}_홈맨아래.png`) });
});
