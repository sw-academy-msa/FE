import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { actor, editState, signInDemo } from './session';
const payment = (page: Page, outcome: string) => editState(page, (s, v) => { s.paymentOutcome = v; }, outcome);
const fiveMinutesLater = (page: Page) => editState(page, s => { s.clockOffset += 300_000; });
async function reserveBag(page: Page) { await page.goto('/#/product/ecobag'); await page.getByRole('button', { name: /남은.*선착순 구매하기/ }).click(); await page.getByRole('button', { name: '내추럴 수량 추가', exact: true }).click(); await page.getByRole('button', { name: '내추럴 수량 추가', exact: true }).click(); await page.getByRole('button', { name: '구매하기', exact: true }).click(); await expect(page).toHaveURL(/checkout/); }
async function agreeAndPay(page: Page) { await page.getByRole('checkbox', { name: /주문 내용과 판매조건/ }).check(); await page.getByRole('button', { name: /안에 결제하기/ }).click(); }
async function state(page: Page) { return page.evaluate(() => JSON.parse(localStorage.getItem('stockdrop:v1')!)); }
function pdfBuffer() { return Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF'); }

test.beforeEach(async ({ page }) => { await signInDemo(page); });

test('홈 검색·카테고리 필터·외부 상품 새 탭 열기', async ({ page }) => {
  await page.getByRole('button', { name: '문구', exact: true }).click(); await expect(page.getByRole('heading', { name: 'A5 데일리 노트' })).toBeVisible(); await expect(page.getByRole('heading', { name: '모듈 수납 바구니' })).toHaveCount(0);
  await page.getByLabel('상품 검색').fill('검색되지않는상품'); await expect(page.getByText('검색 결과가 없어요')).toBeVisible(); await expect(page.getByRole('button', { name: '필터 초기화' })).toHaveCount(0); await page.getByLabel('상품 검색').fill('');
  await page.goto('/#/product/ecobag'); await page.getByRole('link', { name: /기존 판매처에서 상품 보기/ }).click(); const popupPromise = page.waitForEvent('popup'); await page.getByRole('button', { name: '이동하기', exact: true }).click(); const popup = await popupPromise; await expect(popup.getByRole('heading', { name: '데일리 코튼 에코백' })).toBeVisible(); await popup.close(); await expect(page).toHaveURL(/product\/ecobag/);
  await page.goto('/#/product/notebook'); await expect(page.getByRole('button', { name: '판매 시작 전 · 구매할 수 없어요' })).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('재고 확보·새로고침·결제·판매자 출고·배송완료가 같은 주문으로 연결', async ({ page }) => {
  await reserveBag(page); const before = (await state(page)).holds[0].expiresAt; await page.reload(); expect((await state(page)).holds[0].expiresAt).toBe(before);
  await expect(page.getByText('41,000원', { exact: true }).first()).toBeVisible(); await agreeAndPay(page); await expect(page.getByRole('heading', { name: '축하해요!' })).toBeVisible();
  const order = (await state(page)).orders.find((o: any) => o.productId === 'ecobag' && o.userId === 'buyer' && o.status === 'paid'); expect(order.lines.map((l: any) => [l.name, l.quantity])).toEqual([['내추럴', 2]]);
  await actor(page, 'seller'); await page.goto(`/#/seller/orders/${order.id}`); await page.getByRole('button', { name: '송장 등록', exact: true }).click(); await page.getByLabel('운송장 번호', { exact: true }).fill('789456123000'); await page.getByRole('button', { name: '등록하기', exact: true }).click();
  await page.getByRole('button', { name: '배송완료 확인', exact: true }).click(); await page.getByRole('button', { name: '배송완료 처리', exact: true }).click(); await expect(page.getByRole('heading', { name: '배송이 완료됐어요' })).toBeVisible();
  await actor(page, 'buyer'); await page.goto(`/#/orders/${order.id}`); await page.reload(); expect((await state(page)).orders.find((o: any) => o.id === order.id).status).toBe('delivered');
});

test('결제 결과 확인 중에는 5분이 지나도 재고가 반환되지 않고 승인 후 한 번만 확정', async ({ page }) => {
  await payment(page, 'pending'); await reserveBag(page); await agreeAndPay(page); await expect(page.getByRole('button', { name: '결제 결과 다시 확인' })).toBeVisible();
  await fiveMinutesLater(page); await expect(page.getByRole('button', { name: '결제 결과 다시 확인' })).toBeVisible(); expect((await state(page)).holds[0].status).toBe('pending');
  await payment(page, 'success'); await page.getByRole('button', { name: '결제 결과 다시 확인' }).click(); await expect(page.getByRole('heading', { name: '축하해요!' })).toBeVisible(); expect((await state(page)).orders.filter((o: any) => o.productId === 'ecobag' && o.userId === 'buyer' && o.status === 'paid')).toHaveLength(1);
});

test('5분 만료와 새로고침 시 재고 확보 시간 연장 방지', async ({ page }) => {
  await reserveBag(page); await fiveMinutesLater(page); await expect(page.getByText(/만료되어 확보한 재고가 해제됐어요/)).toBeVisible(); await page.reload(); await expect(page.getByText('주문이 취소됐어요')).toBeVisible(); await expect(page.getByRole('button', { name: /안에 결제하기/ })).toHaveCount(0);
});

test('결제 중 타이머가 0이 되면 바로 만료 화면으로 바뀌고 새로고침해도 유지, 다시 구매하기는 새 주문으로', async ({ page }) => {
  await reserveBag(page); const oldId = (await state(page)).holds[0].id;
  await editState(page, s => { s.holds[0].expiresAt = Date.now() + 2500; }); // 남은 시간 2.5초
  await expect(page.getByRole('button', { name: /안에 결제하기/ })).toBeVisible();
  // 새로고침 없이 타이머가 0이 되는 순간 화면 전체가 만료 화면으로 바뀐다
  await expect(page.getByText('시간 만료', { exact: true }).first()).toBeVisible(); await expect(page.getByText('00:00')).toBeVisible();
  await expect(page.getByRole('heading', { name: /주문이 취소됐어요/ })).toBeVisible(); await expect(page.getByText('재고 해제', { exact: true })).toBeVisible();
  await expect(page.getByText('안에 결제하기')).toHaveCount(0); await expect(page.getByText('배송지', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await expect(page.getByText('재고 확보', { exact: true })).toBeVisible(); await expect(page.getByText('결제 만료', { exact: true })).toBeVisible(); await expect(page.getByText('남은 수량', { exact: true })).toBeVisible();
  await page.reload(); await expect(page.getByRole('heading', { name: /주문이 취소됐어요/ })).toBeVisible(); await expect(page.getByRole('checkbox')).toHaveCount(0);
  // 다시 구매하기: 만료된 주문을 다시 열지 않고 같은 상품·옵션·수량으로 새 주문
  await page.getByRole('button', { name: '다시 구매하기' }).click();
  await expect(page.getByRole('button', { name: /안에 결제하기/ })).toBeVisible();
  const st = await state(page); const fresh = st.holds.find((h: any) => h.id !== oldId && h.status === 'reserved');
  expect(page.url()).toContain(fresh.id); expect(fresh.lines.map((l: any) => [l.name, l.quantity])).toEqual([['내추럴', 2]]); expect(st.holds.find((h: any) => h.id === oldId).status).toBe('released');
});

test('다시 구매하기에서 재고가 없으면 재고 확보 실패 안내가 뜬다', async ({ page }) => {
  await reserveBag(page);
  await editState(page, s => { s.holds[0].expiresAt = Date.now() - 1000; s.products.find((p: any) => p.id === 'ecobag').endsAt = Date.now() - 500; }); // 만료 + 판매 종료
  await page.getByRole('button', { name: '다시 구매하기' }).click();
  await expect(page).toHaveURL(/product\/ecobag/); await expect(page.getByRole('dialog', { name: '옵션 선택' })).toBeVisible(); await expect(page.getByText(/판매 시간에만 구매할 수 있습니다/)).toBeVisible();
});

test('사업자 PDF 신청 후 운영자 승인 시 기존 구매 권한과 주문이 유지', async ({ page }) => {
  // 출고지·반품 주소는 주소 검색으로만 채워지므로 신청서 임시저장에 미리 넣어 둔다
  await page.evaluate(() => localStorage.setItem('application-draft:buyer', JSON.stringify({ displayName: '나의 상점', name: '김서윤', email: 'buyer@example.com', phone: '01012345678', bank: '신한은행', account: '', shippingPostal: '04782', shippingAddress: '서울시 성동구 성수이로 10', returnPostal: '04782', returnAddress: '서울시 성동구 성수이로 10' })));
  await page.goto('/#/apply'); await expect(page.getByLabel('쇼핑몰 URL')).toHaveCount(0); await expect(page.getByRole('button', { name: '입점 심사 요청하기' })).toBeDisabled();
  await page.getByLabel('사업자등록증 PDF 첨부').setInputFiles({ name: '사업자등록증.pdf', mimeType: 'application/pdf', buffer: pdfBuffer() }); await expect(page.getByText('사업자등록증.pdf', { exact: true })).toBeVisible(); await page.reload(); await expect(page.getByText('사업자등록증.pdf', { exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: '정산 계좌번호', exact: true }).fill('110123456789'); await expect(page.getByRole('button', { name: '입점 심사 요청하기' })).toBeEnabled();
  // 신청 전송은 백엔드 API 연결 후 검증 — 지금은 접수된 신청을 상태에 넣고 운영자 승인부터 확인
  const orderCount = (await state(page)).orders.length;
  await editState(page, s => { s.applications.push({ id: 'SP-E2E-1', userId: 'buyer', displayName: '나의 상점', name: '김서윤', email: 'buyer@example.com', phone: '01012345678', document: { id: 'doc-e2e', name: '사업자등록증.pdf', size: 1, uploadedAt: Date.now() }, bank: '신한은행', account: '110123456789', shippingAddress: '서울시 성동구 성수이로 10', returnAddress: '서울시 성동구 성수이로 10', status: 'pending', submittedAt: Date.now() }); });
  const app = { id: 'SP-E2E-1', displayName: '나의 상점' };
  await actor(page, 'admin'); await page.goto('/#/admin/applications'); await page.getByRole('link', { name: new RegExp(app.displayName) }).click(); await expect(page).toHaveURL(new RegExp(`#/admin/${app.id}$`));
  await expect(page.getByRole('button', { name: '승인하기', exact: true })).toBeDisabled(); await page.getByRole('button', { name: '열람하기' }).click();
  await page.getByRole('button', { name: '승인하기', exact: true }).click(); await page.getByRole('button', { name: '승인하기', exact: true }).last().click(); await expect(page).toHaveURL(/#\/admin\/applications$/); expect((await state(page)).applications.find((a: any) => a.id === app.id).status).toBe('approved');
  // 승인 뒤에는 전환 버튼 없이 마이페이지 하나에 판매 관리와 구매 메뉴가 함께 있고, 하단 메뉴도 하나다
  await actor(page, 'buyer'); await page.goto('/#/my'); expect((await state(page)).orders).toHaveLength(orderCount);
  await expect(page.getByRole('button', { name: /모드로 전환/ })).toHaveCount(0);
  // 판매자 마이페이지는 허브(카드 네 개)로 나뉘었다: 판매 관리·내 구매 카드에서 하위 화면으로 들어간다
  await page.getByRole('link', { name: /판매 관리/ }).click(); await expect(page.getByText('판매 상품 관리')).toBeVisible(); await page.goBack(); await page.getByRole('link', { name: /내 구매/ }).click(); await expect(page.getByText('주문 · 배송 조회')).toBeVisible(); await page.goBack(); await expect(page.getByRole('link', { name: '계정 설정' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: '하단 메뉴' })).toBeVisible();
  await page.goto('/#/seller/my'); await expect(page).toHaveURL(/#\/my$/);
});

test('운영자 입점 반려는 확인창을 거쳐 목록으로 돌아간다', async ({ page }) => {
  await editState(page, s => { s.applications.push({ id: 'SP-TEST-1', userId: 'buyer', displayName: '반려 테스트 상점', name: '김서윤', email: 'buyer@example.com', phone: '01012345678', document: { id: 'doc-x', name: '사업자등록증.pdf', size: 1, uploadedAt: Date.now() }, bank: '신한은행', account: '110123456789', shippingAddress: '서울', returnAddress: '서울', salesUrl: 'https://coupang.com/vp/products/7348215906', status: 'pending', submittedAt: Date.now() }); });
  await actor(page, 'admin'); await page.goto('/#/admin/SP-TEST-1'); await page.getByRole('button', { name: '열람하기' }).click(); await expect(page.getByRole('button', { name: '반려', exact: true })).toBeDisabled(); const popup = page.waitForEvent('popup'); await page.getByRole('link', { name: '열기', exact: true }).click(); await (await popup).close();
  await page.getByRole('button', { name: '반려', exact: true }).click(); await expect(page.getByRole('button', { name: '반려하기' })).toBeDisabled(); await page.getByLabel('입점 반려 사유').fill('사업자등록증 상호와 표시 이름이 달라요.'); await page.getByRole('button', { name: '반려하기' }).click();
  await expect(page).toHaveURL(/#\/admin\/applications$/); expect((await state(page)).applications.find((a: any) => a.id === 'SP-TEST-1').status).toBe('rejected');
});

test('비PDF 업로드·운영자 접근·승인 전 상품 등록 차단', async ({ page }) => {
  await page.goto('/#/apply'); await page.getByLabel('사업자등록증 PDF 첨부').setInputFiles({ name: '가짜.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') }); await expect(page.getByRole('alert')).toContainText('올바른 PDF'); await expect(page.getByRole('button', { name: '입점 심사 요청하기' })).toBeDisabled();
  await page.goto('/#/admin'); await expect(page.getByText('운영자만 사용할 수 있습니다.')).toBeVisible(); await page.goto('/#/seller/new'); await expect(page.getByText('승인된 판매자만 상품을 등록할 수 있습니다.')).toBeVisible();
});

test('마이페이지에서 연 화면: 알림 설정은 설정 모드, 주문·배송은 뒤로 가기, FAQ는 펼침·전체 목록 분리', async ({ page }) => {
  await page.goto('/#/my');
  await page.getByRole('button', { name: /알림 설정/ }).click();
  await expect(page.getByRole('heading', { name: '알림 설정' })).toBeVisible();
  await expect(page.getByRole('button', { name: '건너뛰기' })).toHaveCount(0); await expect(page.getByText('/ 2')).toHaveCount(0);
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page).toHaveURL(/#\/my$/);
  await page.getByRole('navigation', { name: '하단 메뉴' }).getByRole('link', { name: '주문' }).click();
  await expect(page.getByRole('heading', { name: '주문 / 배송' })).toBeVisible(); await expect(page.getByRole('button', { name: '이전 화면' })).toHaveCount(0);
  await page.goto('/#/my'); await page.getByText('주문 · 배송 조회').first().click();
  await expect(page.getByRole('button', { name: '이전 화면' })).toBeVisible();
  await page.goto('/#/support');
  await page.getByRole('button', { name: /선착순 재고는 어떻게 확보하나요/ }).click();
  await expect(page.getByText(/결제를 먼저 완료한 순서대로/)).toBeVisible();
  await page.getByRole('link', { name: /전체 보기/ }).click();
  await expect(page.getByRole('heading', { name: '자주 묻는 질문' })).toBeVisible(); await expect(page.getByRole('heading', { name: '고객 지원' })).toHaveCount(0);
});

test('운영자는 운영자 마이페이지만: 구매자 주소는 돌려보내고 하단 메뉴 없음, 상품 상세는 구매 불가', async ({ page }) => {
  await actor(page, 'admin'); await page.goto('/#/');
  await expect(page).toHaveURL(/#\/admin$/); await expect(page.getByRole('heading', { name: '운영자 마이페이지' })).toBeVisible();
  for (const name of ['입점 심사', '판매 심사', '판매자 목록', '문의 관리']) await expect(page.getByRole('link', { name: new RegExp(name) })).toBeVisible();
  await expect(page.getByRole('button', { name: '로그아웃' })).toBeVisible(); await expect(page.getByRole('navigation')).toHaveCount(0);
  await page.goto('/#/orders'); await expect(page).toHaveURL(/#\/admin$/);
  await page.getByRole('link', { name: /입점 심사/ }).click(); await expect(page.getByRole('heading', { name: '입점 심사 목록' })).toBeVisible();
  await page.goto('/#/admin/products'); await expect(page.getByRole('heading', { name: '판매 심사 목록' })).toBeVisible();
  await page.goto('/#/product/ecobag'); await expect(page.getByText('운영자 계정은 구매할 수 없어요')).toBeVisible(); await expect(page.getByRole('button', { name: /선착순 구매하기/ })).toHaveCount(0);
});

test('판매자는 본인 상품을 구매할 수 없고 판매 현황으로 간다', async ({ page }) => {
  await actor(page, 'seller'); await page.goto('/#/product/ecobag');
  await expect(page.getByText('내가 판매하는 상품이에요')).toBeVisible(); await expect(page.getByRole('button', { name: /선착순 구매하기/ })).toHaveCount(0);
  await page.getByRole('link', { name: '판매 현황 보기' }).click(); await expect(page).toHaveURL(/#\/seller\/product\/ecobag$/);
});

test('결제 단계 실패(PAYMENT_NOT_COMPLETED)는 결제 실패 화면, 재고 실패가 아니다', async ({ page }) => {
  await editState(page, s => { s.holds.push({ id: 'h-fail', userId: 'buyer', productId: 'ecobag', lines: [{ optionId: 'natural', name: '내추럴', quantity: 1 }], status: 'released', failureCode: 'PAYMENT_NOT_COMPLETED' }); });
  await page.goto('/#/checkout/h-fail');
  await expect(page.getByRole('heading', { name: '결제가 완료되지 않았어요' })).toBeVisible(); await expect(page.getByText('결제가 승인되지 않았어요')).toBeVisible(); await expect(page.getByText('확보한 재고를 반환했어요')).toBeVisible();
  await expect(page).toHaveURL(/#\/checkout\/h-fail$/); await expect(page.getByText('재고를 확보하지 못했어요')).toHaveCount(0);
});

test('판매 심사 반려는 반려 사유와 물품 확인 미통과 항목을 한 화면에', async ({ page }) => {
  await editState(page, s => { const p = s.products.find((x: any) => x.id === 'ecobag'); p.published = false; p.rejectionReason = '[한정 판매가] 더 낮춰 주세요' + String.fromCharCode(10) + '[물품 확인 · 구성품] 설명서가 빠졌어요'; });
  await actor(page, 'seller'); await page.goto('/#/seller/published/ecobag');
  await expect(page.getByRole('heading', { name: '판매 심사 결과' })).toBeVisible(); await expect(page.getByText('판매 심사 반려')).toBeVisible();
  await expect(page.getByText('더 낮춰 주세요')).toBeVisible(); await expect(page.getByRole('heading', { name: '물품 확인' })).toBeVisible(); await expect(page.getByText('1개 항목 미통과')).toBeVisible(); await expect(page.getByText('설명서가 빠졌어요')).toBeVisible();
});

test('운영자는 판매 심사 상세에서 사진을 크게 열어 넘겨 보고 검수 항목을 보며 반려로 이어갈 수 있다', async ({ page }) => {
  await editState(page, s => { const p = s.products.find((x: any) => x.id === 'ecobag'); p.published = false; p.rejectionReason = undefined; p.images = [p.images[0], p.images[0], p.images[0]]; });
  await actor(page, 'admin'); await page.goto('/#/admin/products/ecobag');
  await page.getByRole('button', { name: '사진 1 크게 보기' }).click();
  const viewer = page.getByRole('dialog', { name: '사진 크게 보기' }); await expect(viewer).toBeVisible(); await expect(viewer.getByText('1 / 3')).toBeVisible();
  await viewer.getByRole('button', { name: '다음 사진' }).click(); await expect(viewer.getByText('2 / 3')).toBeVisible();
  await viewer.getByRole('button', { name: '확대' }).click(); await expect(viewer.getByText('150%')).toBeVisible();
  await expect(viewer.getByRole('checkbox', { name: /정품 여부/ })).toBeVisible();
  await viewer.getByRole('button', { name: '반려' }).click(); await expect(viewer).toHaveCount(0); await expect(page.getByRole('heading', { name: '판매 심사 반려' })).toBeVisible();
});

test('정산 은행은 직접 입력이 아니라 아래에서 올라오는 선택 시트로 고른다', async ({ page }) => {
  await actor(page, 'buyer'); await page.goto('/#/apply');
  await page.getByRole('button', { name: '정산 은행' }).click();
  const list = page.getByRole('listbox', { name: '은행 목록' }); await expect(list.getByRole('option')).toHaveCount(20);
  await list.getByRole('option', { name: '카카오뱅크' }).click(); await expect(list).toHaveCount(0);
  await expect(page.getByRole('button', { name: '정산 은행' })).toContainText('카카오뱅크');
});

test('운영자 판매 심사 상세: AI 질문에서 온 FAQ는 배지와 함께 질문·판매자 답을 보여 준다', async ({ page }) => {
  await editState(page, s => { const p = s.products.find((x: any) => x.id === 'ecobag'); p.published = false; p.rejectionReason = undefined; p.faqs = [{ id: 'f1', question: '실측 사이즈를 알려 주세요', answer: '가로 30cm', confirmed: true, suggestionId: 's1' }, { id: 'f2', question: '세탁은 어떻게 하나요?', answer: '손세탁', confirmed: true }]; });
  await actor(page, 'admin'); await page.goto('/#/admin/products/ecobag');
  const faqs = page.getByTestId('admin-faqs'); await expect(faqs).toBeVisible(); await expect(faqs.getByText('AI 질문')).toHaveCount(1);
  await expect(faqs.getByText('Q. 실측 사이즈를 알려 주세요')).toBeVisible(); await expect(faqs.getByText('A. 가로 30cm')).toBeVisible(); await expect(faqs.getByText('Q. 세탁은 어떻게 하나요?')).toBeVisible();
});

test('토스 결제창에서 돌아오면(해시 앞 쿼리) 결제 처리 화면이 받고, 주소의 paymentKey는 지운다', async ({ page }) => {
  await page.goto('/?paymentKey=pk_test&orderId=o1&amount=21000#/payments/toss/success');
  await expect(page).toHaveURL(/#\/payments\/toss\/success$/); expect(page.url()).not.toContain('paymentKey');
  await expect(page.getByRole('navigation', { name: '하단 메뉴' })).toHaveCount(0);
  await page.goto('/#/payments/toss/fail?code=PAY_PROCESS_CANCELED&orderId=o1'); await expect(page).toHaveURL(/#\/payments\/toss\/fail$/);
});

test('알림 설정: 개인 맞춤 상품 추천 자리에 조회 기록 분석 토글 하나, 마케팅 동의 아래 안내', async ({ page }) => {
  await page.goto('/#/notifications/settings?mode=settings&next=%2Fmy');
  await expect(page.getByRole('switch', { name: '개인 맞춤 상품 추천' })).toHaveCount(0);
  const sw = page.getByRole('switch', { name: '관심 상품 알림을 위한 조회 기록 분석' }); await expect(sw).toHaveCount(1);
  await expect(page.getByText('상품 조회 기록을 Google Analytics로 분석해, 관심 있을 만한 새 상품을 알려드려요')).toBeVisible();
  await expect(page.getByText('맞춤 알림을 받으려면 위 두 가지 모두 동의가 필요해요')).toBeVisible();
  // 토글은 다른 설정처럼 하단 '저장'에서 저장된다
  const before = await sw.getAttribute('aria-checked'); await sw.click(); await expect(sw).not.toHaveAttribute('aria-checked', before!);
  await page.getByRole('button', { name: '저장' }).click(); await expect(page).toHaveURL(/#\/my$/);
});
