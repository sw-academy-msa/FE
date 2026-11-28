import { test, expect, type Page, type TestInfo } from '@playwright/test';
import path from 'node:path';
import { actor, blockExternal, editState, signInDemo } from './session';
test.use({ viewport: { width: 390, height: 844 } });
async function capture(page: Page, info: TestInfo, name: string) { await page.screenshot({ path: process.env.THIRD_SCREENSHOTS ? path.join(process.env.THIRD_SCREENSHOTS, `3차_${name}.png`) : info.outputPath(`${name}.png`) }); }
async function passwordPage(page: Page, reset = false) {
  await blockExternal(page); await page.goto('/#/welcome'); await page.waitForFunction(() => !!localStorage.getItem('stockdrop:v1'));
  await editState(page, (s, reset) => { s.auth.userId = null; s.auth.onboarded = true; s.activeUserId = ''; s.auth.challenges[`${reset ? 'reset' : 'signup'}:new@example.com`] = { verified: true, token: 'fixture-token', expiresAt: Date.now() + 600000 }; }, reset);
  await page.goto(reset ? '/#/reset-password/new?email=new@example.com' : '/#/signup/info?email=new@example.com&name=새회원');
}
async function rules(page: Page, label: string) {
  await page.getByLabel(label, { exact: true }).fill('Password123');
  await expect(page.getByText('영문, 숫자, 특수문자 모두 포함', { exact: true })).toHaveClass(/text-red/);
  await expect(page.getByText('특수문자를 포함해 주세요.', { exact: true })).toBeVisible();
  await page.getByLabel(label, { exact: true }).fill('Password123!');
  await expect(page.getByText('영문, 숫자, 특수문자 모두 포함', { exact: true })).toHaveClass(/text-green/);
  await expect(page.getByText('8~64자', { exact: true })).toHaveClass(/text-green/);
}
test('마이 첫 화면은 제목만 남기고 하위 화면 설명은 유지한다', async ({ page }, info) => {
  await signInDemo(page); await page.goto('/#/my');
  await expect(page.locator('.page-header p')).toHaveCount(0); await capture(page, info, '구매자마이');
  await actor(page, 'seller'); await page.goto('/#/my');
  await expect(page.locator('.page-header p')).toHaveCount(0); await capture(page, info, '판매자마이');
  await page.goto('/#/my/purchases'); await expect(page.getByRole('heading', { name: '내 구매', exact: true })).toBeVisible();
});
test('가입 비밀번호는 빠진 규칙을 빨갛게 알리고 제출을 막는다', async ({ page }, info) => {
  await passwordPage(page);
  await expect(page.getByText('영문, 숫자, 특수문자 모두 포함', { exact: true })).toHaveClass(/text-muted/);
  await rules(page, '비밀번호');
  await page.getByLabel('비밀번호', { exact: true }).fill('Password123'); await page.getByLabel('비밀번호 확인', { exact: true }).fill('Password123');
  await page.getByLabel('휴대폰 번호', { exact: true }).fill('01012345678'); await page.getByLabel('약관 전체 동의').check();
  await page.getByRole('button', { name: '가입하기', exact: true }).click();
  await expect(page.getByText('특수문자를 포함해 주세요.', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/signup\/info/); await capture(page, info, '가입_특수문자없음');
  await page.getByLabel('비밀번호', { exact: true }).fill('Password123!'); await page.getByLabel('비밀번호 확인', { exact: true }).fill('Password123!');
  await expect(page.getByText('특수문자를 포함해 주세요.', { exact: true })).toHaveCount(0); await capture(page, info, '가입_규칙충족');
  const long = 'A1!' + 'a'.repeat(61); await page.getByLabel('비밀번호', { exact: true }).fill(long); await expect(page.getByLabel('비밀번호', { exact: true })).toHaveValue(long);
});
test('재설정과 변경 창도 같은 비밀번호 규칙을 표시한다', async ({ page }) => {
  await passwordPage(page, true); await rules(page, '새 비밀번호');
  await page.getByLabel('새 비밀번호', { exact: true }).fill(''); await page.goto('/#/welcome');
  await actor(page, 'buyer'); await page.goto('/#/my'); await page.getByRole('button', { name: '비밀번호 변경', exact: true }).click();
  await rules(page, '새 비밀번호');
});
