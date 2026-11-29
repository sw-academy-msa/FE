import { test, expect } from '@playwright/test';
import path from 'node:path';
import { blockExternal, editState } from './session';

for (const width of [320, 390]) test(`가입 전화번호 안내 ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 844 });
  await blockExternal(page);
  await page.goto('/#/welcome');
  await page.waitForFunction(() => !!localStorage.getItem('stockdrop:v1'));
  await editState(page, s => { s.auth.userId = null; s.auth.onboarded = true; s.activeUserId = ''; s.auth.challenges['signup:new@example.com'] = { verified: true, token: 'fixture-token', expiresAt: Date.now() + 600000 }; });
  await page.goto('/#/signup/info?email=new@example.com&name=새회원');
  const phone = page.getByLabel('휴대폰 번호', { exact: true }), rule = page.locator('#signup-phone-rule');
  await expect(rule).toHaveText('전화번호를 입력해 주세요');
  await expect(rule).toHaveClass(/text-muted/);
  await expect(phone).not.toHaveAttribute('aria-invalid', 'true');
  await expect(phone).toHaveAttribute('aria-describedby', 'signup-phone-rule');
  await page.getByLabel('비밀번호', { exact: true }).fill('Password123!');
  await page.getByLabel('비밀번호 확인', { exact: true }).fill('Password123!');
  await page.getByLabel('약관 전체 동의').check();
  let signups = 0;
  page.on('request', request => { if (request.url().includes('/v1/auth/signup')) signups++; });
  const capture = async (state: string) => {
    await phone.scrollIntoViewIfNeeded();
    await expect(rule).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await rule.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.screenshot({ path: process.env.SIXTH_SCREENSHOTS ? path.join(process.env.SIXTH_SCREENSHOTS, `6차_가입전화번호_${info.project.name}_${width}_${state}.png`) : info.outputPath(`${state}.png`) });
  };
  await page.getByRole('button', { name: '가입하기', exact: true }).click();
  await expect(phone).toBeFocused();
  await expect(phone).toBeInViewport();
  await expect(rule).toHaveClass(/text-red/);
  await expect(rule).toHaveAttribute('role', 'alert');
  await expect(phone).toHaveAttribute('aria-invalid', 'true');
  await capture('미입력');
  await phone.fill('abcdef');
  await expect(rule).toHaveText('전화번호를 숫자로 입력해 주세요. (예: 010-1234-5678)');
  await expect(rule).toHaveClass(/text-red/);
  await page.getByRole('button', { name: '가입하기', exact: true }).click();
  await expect(phone).toBeFocused();
  expect(signups).toBe(0);
  await capture('형식오류');
  for (const value of ['010-1234-5678', '01012345678']) {
    await phone.fill(value);
    await expect(rule).toHaveText('전화번호 입력 완료');
    await expect(rule).toHaveClass(/text-green/);
    await expect(phone).not.toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('button', { name: '가입하기', exact: true })).toBeEnabled();
  }
  await expect(page.getByRole('alert')).toHaveCount(0);
  await capture('정상입력');
});
