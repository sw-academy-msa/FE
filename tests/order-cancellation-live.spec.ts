import { expect, test, type Page } from '@playwright/test';

/*
 * 회원제·쿠폰 화면 HTTP 픽스처 E2E(실제 API 모드 개발 서버, VITE_FEATURE_MEMBERSHIP_COUPON=true).
 * 응답 모양은 백엔드 main 소스와 같게 맞췄다:
 *  - AccountService MembershipResponse, MembershipCancellationResponse
 *  - PaymentService MembershipResponse(/me), MembershipConfigurationResponse
 *  - CouponService IssueResponse, ApplicableCouponResponse, PublicCampaignResponse(CampaignResponse, DefinitionResponse)
 *  - OrderCommandService CheckoutResponse(쿠폰, 멤버십 금액 필드), OrderRequests.Create(couponIssueId)
 *  - OrderQueryService OrderResponses.Detail, AIService BehaviorRequest(events 1~20)
 * 운영 서버는 호출하지 않는다.
 */
test.skip(process.env.STOCKDROP_REAL_TEST !== 'true', '실제 API 모드 HTTP fixture 전용');


const iso = (ms: number) => new Date(ms).toISOString();
const NOW_MS = () => Date.now();
/** 토스 SDK v2 대역: requestBillingAuth가 서버가 준 귀환 주소로 이동한다(where: 쿼리를 해시 안 또는 해시 앞에) */
const tossSdk = async (page: Page, mode: 'hash' | 'search' | 'fail' | 'reject') => { await page.evaluate(() => { delete (window as any).TossPayments; }); await page.route('https://js.tosspayments.com/v2/standard', route => route.fulfill({ contentType: 'application/javascript', body: `window.TossPayments = function (clientKey) { return { payment: function (o) { return { requestBillingAuth: function (r) { var mode = '${mode}'; if (mode === 'fail' || mode === 'reject') { location.href = r.failUrl + (mode === 'fail' ? '?code=PAY_PROCESS_CANCELED' : '?code=PAY_PROCESS_ABORTED') + '&message=' + encodeURIComponent('카드 인증을 완료하지 못했어요.'); } else if (mode === 'hash') { location.href = r.successUrl + '?customerKey=' + o.customerKey + '&authKey=ak_hash'; } else { var u = new URL(r.successUrl); location.href = u.origin + '/?customerKey=' + o.customerKey + '&authKey=ak_search' + u.hash; } return new Promise(function () {}); } }; } }; };` })); };
const ACC = '6f1d2c3b-4a59-4e8f-9a0b-1c2d3e4f5a6b';
const P1 = '0b9e4b1a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const C1 = '11111111-2222-4333-8444-555555555555', C2 = '21111111-2222-4333-8444-555555555555', C3 = '31111111-2222-4333-8444-555555555555';
const ORDER = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const address = { recipientName: '홍길동', recipientPhone: '01012345678', postalCode: '06236', roadAddress: '서울 강남구 테헤란로 1', detailAddress: '1층', deliveryMemo: null };
const items = [{ optionId: 'opt1', label: '오프화이트 / M', quantity: 1 }];
const coupon = (issueId: string, o: Record<string, unknown> = {}) => ({ issueId, name: '회원 전용 쿠폰', discountType: 'AMOUNT', amount: 3000, rateBps: null, maxDiscount: null, minItemsAmount: 10000, scope: 'ALL', productId: null, validUntil: iso(Date.now() + 2 * 86_400_000), status: 'ISSUED', ...o });
const detail = (o: Record<string, unknown> = {}) => ({ id: P1, name: '코튼 데일리 셔츠', brandOrStore: '아틀리에 노트', category: '셔츠', price: 50000, status: 'ON_SALE', startsAt: iso(Date.now() - 600_000), endsAt: iso(Date.now() + 7_200_000), soldOutAt: null, stock: { initialQuantity: 10, confirmedQuantity: 1, availableQuantity: 9, approximate: false }, metadata: { version: 1, occurredAt: iso(Date.now()), projectedAt: iso(Date.now()) }, images: [], sellerId: 'seller-x', description: '새 상품', sourceUrl: 'https://shop.example.com/1', shippingFee: 3000, dispatchBusinessDays: 2, perAccountLimit: 3, shippingNotice: null, purchaseNotice: null, disposalReason: null, attributes: [], dimensions: [], options: [{ id: 'opt1', label: '오프화이트 / M', selections: {}, availableQuantity: 9 }], faqs: [], canAttemptPurchase: true, serverTime: iso(Date.now()), ...o });
const membership = (o: Record<string, unknown> = {}) => ({ state: 'ACTIVE', active: true, entitlementUntil: '2026-12-25T15:00:00Z', periodEnd: '2026-12-25T15:00:00Z', autoRenew: true, amount: 4900, currency: 'KRW', sourceVersion: 3, cancelRequested: false, updatedAt: iso(Date.now()), ...o });
const NONE = { state: 'NONE', active: false, entitlementUntil: null, periodEnd: null, autoRenew: false, amount: 0, currency: 'KRW', sourceVersion: 0, cancelRequested: false, updatedAt: null };
const BILLING_NONE = { subscriptionId: null, state: 'NONE', autoRenew: false, periodStart: null, periodEnd: null, entitlementUntil: null, nextChargeAt: null, amount: 0, currency: 'KRW', version: 0, billingRegistrationRequired: true };
const CONFIG = { clientKey: 'test_ck_x', planVersion: 'monthly-v1', amount: 4900, currency: 'KRW', termsVersion: 'recurring-v1', successUrl: 'https://stockdrop.cloud/membership/billing/success', failUrl: 'https://stockdrop.cloud/membership/billing/fail' };
const checkout = (o: Record<string, unknown> = {}) => ({ orderId: ORDER, orderNumber: 'SD-' + ORDER, version: 2, state: 'HELD', delivery: null, productId: P1, sellerId: 'seller-x', productName: '코튼 데일리 셔츠', brandOrStore: '아틀리에 노트', items, address, unitPrice: 50000, shippingFee: 3000, originalShippingFee: 3000, membershipShippingDiscount: 3000, effectiveShippingFee: 0, totalAmount: 47000, itemsAmount: 50000, couponIssueId: C1, couponState: 'LOCKED', couponRejectCode: null, couponDiscount: 3000, dispatchBusinessDays: 2, expiresAt: iso(Date.now() + 300_000), serverTime: iso(Date.now()), paymentAttemptId: null, confirmedAt: null, carrier: null, trackingNumber: null, purchaseConfirmedAt: null, failureCode: null, termsVersion: 'v1', ...o });

interface Server { cancelDelay?: number; checkoutNetworkOnce?: boolean; auxHang?: boolean; cancelStatus?: number; cancelNetwork?: boolean; cancelPosts?: number; readsAfterCancel?: number; seller?: boolean; campaignProduct?: string; membership: unknown; billing: unknown; consent: boolean; mine: Record<string, unknown[]>; applicable: unknown[]; checkout: Record<string, unknown>; orderDetail?: Record<string, unknown>; aiEvents: { name: string; productId?: string; couponIssueId?: string; promotionId?: string; clientEventId: string }[]; created: Record<string, unknown>[]; claims: number; cancels: number; refreshes: number; alerts: string[]; product?: Record<string, unknown>; sessions: { key: string | null; body: Record<string, unknown> }[]; completions: { key: string | null; body: Record<string, unknown>; url: string }[]; withdraws: number; sessionError?: string; afterComplete?: () => void }
const server = (o: Partial<Server> = {}): Server => ({ membership: membership(), billing: null, consent: true, mine: { AVAILABLE: [coupon(C1), coupon(C2, { name: '첫 구매 쿠폰', amount: 1000, validUntil: iso(Date.now() + 30 * 86_400_000) }), coupon(C3, { name: '가을 쿠폰', amount: 5000, status: 'LOCKED' })], USED: [coupon('u1', { status: 'USED' })], EXPIRED: [] }, applicable: [{ coupon: coupon(C1), estimatedDiscount: 3000 }, { coupon: coupon(C2, { name: '첫 구매 쿠폰', amount: 1000 }), estimatedDiscount: 1000 }], checkout: checkout(), aiEvents: [], created: [], claims: 0, cancels: 0, refreshes: 0, alerts: [], sessions: [], completions: [], withdraws: 0, ...o });

async function serve(page: Page, sv: Server) {
  await page.route('**/__dev/registration-metadata', route => route.fulfill({ status: 204 }));
  await page.route(/\/(?:pg\/)?api\/v1\//, async route => {
    const url = new URL(route.request().url()), path = url.pathname.replace(/^\/pg/, ''), method = route.request().method();
    const body = () => route.request().postDataJSON() as Record<string, unknown>;
    let data: unknown = {}, status = 200;
    if (sv.auxHang && sv.cancelPosts && (path.endsWith('/coupons/me') || path.endsWith(`/v1/products/${P1}`))) return;
    if (path.endsWith('/auth/csrf')) data = { headerName: 'X-CSRF', token: 'csrf' };
    else if (path.endsWith('/auth/login') || path.endsWith('/auth/refresh')) { if (path.endsWith('/refresh')) sv.refreshes++; data = { accessToken: 'test-token', accountId: ACC, roles: sv.seller ? ['BUYER', 'SELLER'] : ['BUYER'], expiresAt: '2030-01-01T00:00:00Z', tokenType: 'Bearer' }; }
    else if (path.endsWith('/accounts/me')) data = { id: ACC, name: '김민지', roles: sv.seller ? ['BUYER', 'SELLER'] : ['BUYER'] };
    else if (path.endsWith('/ai/analytics/identity')) { if (!sv.consent) { await route.fulfill({ status: 404, json: { code: 'PERSONALIZATION_NOT_FOUND', message: '없음' } }); return; } data = { analyticsId: '7a7a7a7a-1b1b-4c4c-8d8d-9e9e9e9e9e9e', consentedAt: iso(0) }; }
    else if (path.endsWith('/ai/events') && method === 'POST') { sv.aiEvents.push(...(body().events as Server['aiEvents'])); status = 202; data = null; }
    else if (path.endsWith('/accounts/me/membership/cancellation') && method === 'DELETE') { sv.withdraws++; sv.membership = membership({ sourceVersion: 9 }); status = 202; data = { commandId: 'd0d0d0d0-1111-4222-8333-444444444444', status: 'PENDING', refreshRequired: true }; }
    else if (path.endsWith('/payments/memberships/auth-sessions') && method === 'POST') { if (sv.sessionError) { await route.fulfill({ status: 409, json: { code: sv.sessionError, message: '충돌' } }); return; } sv.sessions.push({ key: route.request().headers()['idempotency-key'] ?? null, body: body() }); if (!(sv.membership as { active?: boolean }).active) sv.billing = { ...BILLING_NONE, subscriptionId: 's1', state: 'PENDING', autoRenew: true, billingRegistrationRequired: true }; status = 201; data = { sessionId: '5e5e5e5e-1111-4222-8333-' + String(sv.sessions.length).padStart(12, '0'), customerKey: 'ck_test', clientKey: 'test_ck_x', expiresAt: iso(NOW_MS() + 600_000), successUrl: url.origin + '/#/membership/billing/success', failUrl: url.origin + '/#/membership/billing/fail' }; }
    else if (path.includes('/payments/memberships/auth-sessions/') && path.endsWith('/completion') && method === 'POST') { sv.completions.push({ key: route.request().headers()['idempotency-key'] ?? null, body: body(), url: page.url() }); sv.afterComplete?.(); status = 202; data = { subscriptionId: 's1', operationStatus: 'PENDING', refreshRequired: true }; }
    else if (path.endsWith('/accounts/me/membership/cancellation') && method === 'POST') { sv.cancels++; sv.membership = membership({ cancelRequested: true }); status = 202; data = { commandId: 'c0c0c0c0-1111-4222-8333-444444444444', status: 'ACCEPTED', refreshRequired: true }; }
    else if (path.endsWith('/accounts/me/membership')) data = sv.membership;
    else if (path.endsWith('/payments/memberships/me')) data = sv.billing ?? BILLING_NONE;
    else if (path.endsWith('/payments/memberships/configuration')) data = CONFIG;
    else if (path.endsWith('/coupons/me/applicable')) data = Number(url.searchParams.get('itemsAmount')) >= 10000 ? sv.applicable : [];
    else if (path.endsWith('/coupons/me')) data = sv.mine[url.searchParams.get('status') ?? 'AVAILABLE'] ?? [];
    else if (path.endsWith('/coupons/campaigns/WELCOME_1000/claims') && method === 'POST') { sv.claims++; status = 201; data = coupon('41111111-2222-4333-8444-555555555555', { name: '웰컴 쿠폰', amount: 1000, minItemsAmount: 0 }); }
    else if (path.endsWith('/coupons/campaigns/WELCOME_1000')) data = { campaign: { productId: sv.campaignProduct, id: 'c-1', code: 'WELCOME_1000', kind: 'CLAIM', totalBudget: 200, issuedCount: 80, status: 'ACTIVE', startsAt: iso(Date.now() - 86_400_000), endsAt: iso(Date.now() + 86_400_000), demo: false }, definition: { id: 'd-1', name: '웰컴 쿠폰', discountType: 'AMOUNT', amount: 1000, rateBps: null, maxDiscount: null, minItemsAmount: 0, scope: 'ALL', status: 'ACTIVE', version: 1 }, remaining: 120, claimed: sv.claims > 0 };
    else if (path.endsWith('/accounts/me/addresses')) data = [{ addressId: 'a1', label: '집', ...address, defaultAddress: true, createdAt: iso(0), updatedAt: iso(0) }];
    else if (path.endsWith('/notifications/product-alerts') && method === 'GET') data = sv.alerts.map(productId => ({ productId, subscribed: true, createdAt: iso(0) }));
    else if (path.includes('/notifications/product-alerts/') && method === 'PUT') { const id = path.split('/').pop()!; sv.alerts.push(id); data = { productId: id, subscribed: true, createdAt: iso(0) }; }
    else if (path.endsWith('/notifications/unread-count')) data = { count: 0 };
    else if (path.endsWith('/orders/checkout-terms')) data = { version: 'v1', title: '결제 약관', content: '약관', effectiveAt: iso(0), contentSha256: 'x' };
    else if (path.endsWith('/v1/orders') && method === 'POST') { sv.created.push(body()); status = 202; data = sv.checkout; }
    else if (path.endsWith(`/orders/${ORDER}/cancellation`) && method === 'POST') {
      sv.cancelPosts = (sv.cancelPosts ?? 0) + 1;
      if (sv.cancelDelay) await new Promise(resolve => setTimeout(resolve, sv.cancelDelay));
      if (sv.cancelNetwork) { await route.abort(); return; }
      status = sv.cancelStatus ?? 202;
      if (status === 409) sv.checkout = checkout({ state: 'STARTING_PAYMENT', version: 3, paymentAttemptId: 'attempt' });
      else if (status === 202) sv.checkout = checkout({ state: 'RELEASING_STOCK', version: 3 });
      data = sv.checkout;
    }
    else if (path.endsWith(`/orders/${ORDER}/checkout`)) {
      if (sv.checkoutNetworkOnce && sv.checkout.state === 'RELEASING_STOCK') { sv.checkoutNetworkOnce = false; await route.abort(); return; }
      if (sv.checkout.state === 'RELEASING_STOCK' && (sv.readsAfterCancel = (sv.readsAfterCancel ?? 0) + 1) >= 2) sv.checkout = checkout({ state: 'FAILED', failureCode: 'BUYER_CANCELED', version: 4 });
      data = sv.checkout;
    }
    else if (path.endsWith(`/v1/orders/${ORDER}`)) data = sv.orderDetail ?? {};
    else if (path.endsWith(`/v1/products/${P1}`)) data = detail(sv.product);
    else if (path.endsWith('/v1/products')) data = { items: [{ ...detail(), image: null }], page: 0, size: 100, totalPages: 1, totalElements: 1, serverTime: iso(Date.now()) };
    else if (path.endsWith('/category-catalog') || path.endsWith('/categories')) data = [];
    await route.fulfill({ status, json: { success: true, code: 'COMMON_SUCCESS', data } });
  });
}
async function login(page: Page, next: string) {
  await page.goto(`/#/login?next=${encodeURIComponent(next)}`);
  await page.getByRole('textbox', { name: '이메일', exact: true }).fill('buyer@example.com');
  await page.getByLabel('비밀번호', { exact: true }).fill('password1!');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
}
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);


/** 상품 화면에서 구매해 결제 화면까지 간다(방문 기록이 있는 실제 이탈 경로) */
const buyToCheckout = async (page: Page) => {
  await page.getByRole('button', { name: /선착순 구매하기/ }).click(); const option = page.getByRole('dialog');
  await option.getByRole('button', { name: '오프화이트 / M 수량 추가' }).click(); await option.getByRole('button', { name: '구매하기', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`checkout/${ORDER}`)); await expect(page.getByRole('heading', { name: '주문 / 결제', exact: true })).toBeVisible();
};
const sheet = (page: Page) => page.getByRole('dialog', { name: '주문을 취소하고 나갈까요?' });
for (const width of [320, 390]) test.describe(`${width}px`, () => {
  test.use({ viewport: { width, height: 844 } });
  test(`결제 전 이탈: 계속 결제와 취소, 수량 반환 ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 }); const sv = server(); await serve(page, sv); await login(page, `/checkout/${ORDER}`);
    await expect(page.getByRole('heading', { name: '주문 / 결제', exact: true })).toBeVisible();
    await page.getByRole('button', { name: '이전 화면', exact: true }).click();
    await expect(sheet(page)).toBeVisible(); await expect(page.getByRole('dialog')).toHaveCount(1); await noOverflow(page);
    await page.screenshot({ path: process.env.CI ? test.info().outputPath('cancellation.png') : `C:/Users/user/Desktop/STOCKDROP-발표/리디자인_후속_캡처/8차_주문취소_${width}_${test.info().project.name}.png` });
    await sheet(page).getByRole('button', { name: '이어서 결제하기' }).click(); await expect(sheet(page)).toHaveCount(0); expect(sv.cancelPosts ?? 0).toBe(0);
    await page.getByRole('button', { name: '이전 화면', exact: true }).click();
    await sheet(page).getByRole('button', { name: '주문 취소하고 나가기' }).click();
    await expect(page.getByRole('status').filter({ hasText: '취소하고 있어요' })).toBeVisible();
    await expect(page).toHaveURL(/#\/$/); expect(sv.cancelPosts).toBe(1);
    const holds = await page.evaluate(() => JSON.parse(localStorage.getItem('stockdrop:v1:live')!).holds);
    expect(holds.find((h: { id: string }) => h.id === ORDER)).toBeUndefined();
    await page.goto(`/#/product/${P1}`); await expect(page.getByRole('button', { name: /선착순 구매하기/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /결제 이어하기/ })).toHaveCount(0);
  });
for (const code of ['PAY_PROCESS_CANCELED', 'USER_CANCEL']) test(`토스 취소 귀환 ${code}`, async ({ page }) => {
  const sv = server(); await serve(page, sv); await login(page, `/payments/toss/fail?orderId=SD-${ORDER}&code=${code}`);
  await expect(sheet(page)).toBeVisible(); await expect(page.getByRole('dialog')).toHaveCount(1);
  await sheet(page).getByRole('button', { name: '이어서 결제하기' }).click(); await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /안에 결제하기/ })).toBeVisible(); expect(sv.cancelPosts ?? 0).toBe(0);
});
test('404 이전 서버는 바로 나가기', async ({ page }) => {
  const sv = server({ cancelStatus: 404 }); await serve(page, sv); await login(page, `/checkout/${ORDER}`);
  await page.getByRole('button', { name: '이전 화면', exact: true }).click();
  await sheet(page).getByRole('button', { name: '주문 취소하고 나가기' }).click(); await expect(page).toHaveURL(/#\/$/);
});
test('네트워크 오류는 시트에서 재시도', async ({ page }) => {
  const sv = server({ cancelNetwork: true }); await serve(page, sv); await login(page, `/checkout/${ORDER}`);
  await page.getByRole('button', { name: '이전 화면', exact: true }).click();
  await sheet(page).getByRole('button', { name: '주문 취소하고 나가기' }).click(); await expect(sheet(page).getByRole('button', { name: '다시 시도' })).toBeVisible();
  sv.cancelNetwork = false; await sheet(page).getByRole('button', { name: '다시 시도' }).click(); await expect(page).toHaveURL(/#\/$/);
});
test('결제 시작 거절은 상태 확인으로', async ({ page }) => {
  const sv = server({ cancelStatus: 409 }); await serve(page, sv); await login(page, `/checkout/${ORDER}`);
  await page.getByRole('button', { name: '이전 화면', exact: true }).click();
  await sheet(page).getByRole('button', { name: '주문 취소하고 나가기' }).click(); await expect(sheet(page)).toContainText('결제 상태를 확인');
  await sheet(page).getByRole('button', { name: '결제 상태 확인' }).click(); await expect(sheet(page)).toHaveCount(0); await expect(page).toHaveURL(new RegExp(ORDER));
});
test('배송지 수정은 확인 없이 이어가고 새로고침은 취소하지 않는다', async ({ page }) => {
  const sv = server(); await serve(page, sv); await login(page, `/checkout/${ORDER}`); await expect(page.getByRole('heading', { name: '주문 / 결제', exact: true })).toBeVisible(); await page.reload();
  await page.getByRole('button', { name: '수정', exact: true }).click(); await expect(page).toHaveURL(/addresses/); await expect(sheet(page)).toHaveCount(0); expect(sv.cancelPosts ?? 0).toBe(0);
});
for (const state of ['EXPIRED', 'VERIFYING_PAYMENT']) test(`${state}은 확인 없이 나가기`, async ({ page }) => {
  const sv = server({ checkout: checkout({ state }) }); await serve(page, sv); await login(page, `/checkout/${ORDER}`);
  await page.getByRole('button', { name: '이전 화면', exact: true }).click(); await expect(page).toHaveURL(/#\/$/); await expect(sheet(page)).toHaveCount(0); expect(sv.cancelPosts ?? 0).toBe(0);
});

test('이미 승인 요청을 보낸 주문은 취소를 표시하지 않는다', async ({ page }) => {
  await page.addInitScript(order => localStorage.setItem('stockdrop:toss-sent', JSON.stringify({ [order]: { paymentKey: 'pk', requestKey: 'rk', done: false } })), ORDER);
  const sv = server(); await serve(page, sv); await login(page, `/checkout/${ORDER}`);
  await page.getByRole('button', { name: '이전 화면', exact: true }).click(); await expect(page).toHaveURL(/#\/$/); await expect(sheet(page)).toHaveCount(0); expect(sv.cancelPosts ?? 0).toBe(0);
});

test('취소 요청 중 닫기와 뒤로 가기를 막고 실패 후 재시도한다', async ({ page }) => {
  const sv = server({ cancelDelay: 2000, cancelNetwork: true }); await serve(page, sv); await login(page, `/product/${P1}`); await buyToCheckout(page);
  await page.getByRole('button', { name: '이전 화면', exact: true }).click(); await sheet(page).getByRole('button', { name: '주문 취소하고 나가기' }).click();
  await expect(sheet(page).getByRole('status').filter({ hasText: '취소하고 있어요' })).toBeVisible(); await sheet(page).getByRole('button', { name: '닫기', exact: true }).click(); await page.goBack();
  await page.waitForTimeout(700); await expect(sheet(page)).toBeVisible(); await expect(sheet(page).getByRole('button', { name: '다시 시도' })).toBeVisible();
  sv.cancelDelay = 0; sv.cancelNetwork = false; await sheet(page).getByRole('button', { name: '다시 시도' }).click(); await expect(page).toHaveURL(new RegExp(`product/${P1}`)); await expect(sheet(page)).toHaveCount(0);
});
test('토스 귀환 취소 접수 뒤 조회 오류도 시트에서 재시도한다', async ({ page }) => {
  const sv = server({ checkoutNetworkOnce: true }); await serve(page, sv); await login(page, `/payments/toss/fail?orderId=SD-${ORDER}&code=USER_CANCEL`);
  await sheet(page).getByRole('button', { name: '주문 취소하고 나가기' }).click(); await expect(sheet(page).getByRole('button', { name: '다시 시도' })).toBeVisible();
  await sheet(page).getByRole('button', { name: '다시 시도' }).click(); await expect(page).toHaveURL(new RegExp(`product/${P1}`));
});
test('쿠폰과 상품 보조 조회가 멈춰도 완료된 취소는 나간다', async ({ page }) => {
  const sv = server({ auxHang: true }); await serve(page, sv); await login(page, `/checkout/${ORDER}`);
  await page.getByRole('button', { name: '이전 화면', exact: true }).click(); await sheet(page).getByRole('button', { name: '주문 취소하고 나가기' }).click();
  await expect(page).toHaveURL(/#\/$/);
});
test('결제 성공 귀환은 취소 시트 없이 주문으로 이동한다', async ({ page }) => {
  const sv = server({ checkout: checkout({ state: 'CONFIRMED', version: 5, confirmedAt: iso(Date.now()) }) }); await serve(page, sv);
  await login(page, `/payments/toss/success?paymentKey=pk&orderId=SD-${ORDER}&amount=47000`);
  await expect(page).toHaveURL(new RegExp(`orders/${ORDER}`)); await expect(sheet(page)).toHaveCount(0); expect(sv.cancelPosts ?? 0).toBe(0);
});
for (const way of ['브라우저 뒤로 가기', '헤더 뒤로 가기'] as const) test(`상품에서 구매한 뒤 ${way}도 주문 취소를 확인한다`, async ({ page }) => {
  const sv = server(); await serve(page, sv); await login(page, `/product/${P1}`); await buyToCheckout(page);
  const back = async () => { if (way === '브라우저 뒤로 가기') await page.goBack(); else await page.getByRole('button', { name: '이전 화면', exact: true }).click(); };
  // 라우터가 주소를 되돌리는 동안에도 시트가 저절로 닫히지 않는다
  await back(); await page.waitForTimeout(700); await expect(sheet(page)).toBeVisible(); await expect(page).toHaveURL(new RegExp(`checkout/${ORDER}`));
  await sheet(page).getByRole('button', { name: '이어서 결제하기' }).click(); await expect(sheet(page)).toHaveCount(0); await expect(page).toHaveURL(new RegExp(`checkout/${ORDER}`)); expect(sv.cancelPosts ?? 0).toBe(0);
  await back(); await page.waitForTimeout(700);
  await sheet(page).getByRole('button', { name: '주문 취소하고 나가기' }).click(); await expect(page).toHaveURL(new RegExp(`product/${P1}`)); await expect(sheet(page)).toHaveCount(0); expect(sv.cancelPosts).toBe(1);
  await expect(page.getByRole('button', { name: /선착순 구매하기/ })).toBeVisible(); await expect(page.getByRole('link', { name: /결제 이어하기/ })).toHaveCount(0);
});
});
