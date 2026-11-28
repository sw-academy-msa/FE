import { test, expect, type Page, type TestInfo } from '@playwright/test';
import path from 'node:path';
import { actor, editState, signInDemo } from './session';
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
async function capture(page: Page, info: TestInfo, name: string) { await page.screenshot({ path: process.env.SCHEDULE_SCREENSHOTS ? path.join(process.env.SCHEDULE_SCREENSHOTS, `5분_${info.project.name}_${name}.png`) : info.outputPath(`${name}.png`) }); }
async function schedule(page: Page) {
  await page.clock.setFixedTime(new Date('2030-01-02T10:02:30'));
  await signInDemo(page); await actor(page, 'seller'); await page.goto('/#/seller/new?step=3');
}
test('시와 분을 나눠 5분 단위로 저장하고 지난 칸을 막는다', async ({ page }, info) => {
  await schedule(page);
  await editState(page, s => { s.drafts.seller.startsAt = '2030-01-03T00:00'; }); await page.goto('/#/seller/new?step=3');
  await page.getByLabel('판매 날짜').fill('2030-01-02');
  const hour = page.getByRole('combobox', { name: '판매 시작 시', exact: true }), minute = page.getByRole('combobox', { name: '판매 시작 분', exact: true });
  await expect(hour).toContainText('10시'); await expect(minute).toContainText('05분');
  await minute.click(); await expect(page.getByRole('listbox', { name: '판매 시작 분' }).getByRole('option')).toHaveCount(12);
  await expect(page.getByRole('option', { name: '00분', exact: true })).toHaveAttribute('aria-disabled','true');
  await capture(page, info, '분선택'); await page.getByRole('option', { name: '15분', exact: true }).click();
  await hour.click(); await expect(page.getByRole('listbox', { name: '판매 시작 시' }).getByRole('option')).toHaveCount(24);
  await expect(page.getByRole('option', { name: '09시', exact: true })).toHaveAttribute('aria-disabled','true');
  await page.getByRole('option', { name: '11시', exact: true }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('stockdrop:v1')!).drafts.seller.startsAt)).toBe('2030-01-02T11:15');
  await expect(page.getByText(/11:15 시작.*14:15 자동 종료/)).toBeVisible(); await expect(page.getByRole('dialog', { name: '판매 시작 시', exact: true })).toHaveCount(0); await capture(page, info, '일정');
  await page.reload(); await expect(minute).toContainText('15분');
});
test('판매 정보 수정도 같은 5분 선택을 사용한다', async ({ page }, info) => {
  await schedule(page);
  await editState(page, s => { delete s.drafts.seller; const p=s.products.find((p: any)=>p.sellerId==='seller'); p.id='schedule-edit'; p.reviewStatus='REJECTED'; p.startsAt=new Date('2030-01-03T12:30').getTime(); });
  await page.goto('/#/seller/new?edit=schedule-edit&step=3');
  await page.getByRole('combobox', { name: '판매 시작 분', exact: true }).click();
  await page.getByRole('option', { name: '35분', exact: true }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('stockdrop:v1')!).drafts.seller.startsAt)).toBe('2030-01-03T12:35');
  await expect(page.getByRole('dialog', { name: '판매 시작 분', exact: true })).toHaveCount(0); await capture(page, info, '수정일정');
});
test('홈 두 줄 간격과 고정 머리는 판매자와 구매자 모두 유지한다', async ({ page }, info) => {
  await signInDemo(page);
  for (const role of ['buyer', 'seller']) {
    await actor(page, role); await page.goto('/#/');
    const tabs=page.getByRole('group',{name:'판매 상태'}), header=page.locator('.home-header');
    const gap=await tabs.evaluate(el=>el.getBoundingClientRect().top-el.previousElementSibling!.getBoundingClientRect().bottom);
    expect(gap).toBeCloseTo(2,0);
    await capture(page,info,`홈_${role}`); await page.evaluate(()=>scrollTo(0,600));
    await expect.poll(async()=>Math.abs((await header.boundingBox())!.y)).toBeLessThan(1);
    await expect(header).toHaveCSS('background-color','rgb(255, 255, 255)');
    await capture(page,info,`홈_${role}_스크롤`);
  }
});
