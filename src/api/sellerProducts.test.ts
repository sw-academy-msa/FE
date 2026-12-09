import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from './client';
import { getRepresentativeImageUrl } from './sellerProducts';
import { StageError, sourceUrlProblem, ATTRIBUTE_NAMES, MOCK_REGISTRATION_METADATA, MAX_ANALYSIS_BYTES, attributeName, attributeProblem, composeShippingNotice, PRODUCT_STATE_MESSAGE, addProductFaq, analysisBlocker, listingProblems, categoriesForCode, categoryForCode, criteriaFor, analysisProblems, analyzeDraft, answerProductInquiry, basicInfoOf, saveProductDraft, deleteProductDraft, createProductDraft, deleteProductFaq, deleteProductImage, getAiAnalysis, getProductImageUrl, getRegistrationMetadata, getSalesSummary, getSellerProduct, getSellerProductWithImages, listProductImages, listRevisions, listSellerProductInquiries, listSellerProducts, optionPayload, pollAiAnalysis, reorderProductImages, requestAiAnalysis, saveBasicInfo, saveDetails, saveOptions, savePricingShipping, saveRegistrationFaqs, saveSchedule, sellerProductFromApi, submitListing, submitReview, submitRevision, submitRevisionFromDraft, updateProductFaq, uploadProductImage } from './sellerProducts';
import { blankDraft, optionKey } from '../domain';
import type { Draft } from '../domain';
import type { SellerProductDto } from './types';

const dto = (o: Partial<SellerProductDto> = {}): SellerProductDto => ({
  id: 'p1', sellerId: 's1', version: 0, status: 'DRAFT', name: null, description: null, sourceUrl: null, category: null, price: null, shippingFee: null, dispatchBusinessDays: null, perAccountLimit: null, shippingNotice: null, purchaseNotice: null,
  disposalReason: null, startsAt: null, endsAt: null, reviewReason: null, options: [], brandOrStore: null, attributes: [], optionDimensions: [], dispatchAddress: null, returnAddress: null, addressesCapturedAt: null, faqs: [], ...o,
});
type Call = { url: string; method: string; body?: any };
/** 호출 순서대로 handler가 응답 data를 돌려준다. 상품 PUT은 version을 1씩 올려 돌려준다 */
function fake(handler: (c: Call) => unknown) {
  const calls: Call[] = [];
  api.configure({ mock: false, fetch: (async (u: RequestInfo | URL, init?: RequestInit) => {
    const c = { url: String(u), method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined }; calls.push(c);
    return new Response(JSON.stringify({ success: true, code: 'COMMON_SUCCESS', message: '', data: handler(c) }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch });
  return calls;
}
afterEach(() => api.configure({ fetch: undefined }));
const sig = (c: Call) => `${c.method} ${c.url.replace(/^(\/pg)?\/api\/v1/, '')}`;

describe('변환', () => {
  it.each([null, 'AI_ANALYSIS_ATTEMPTS_EXHAUSTED', 'AI_NOT_FOUND'])('FAILED 분석은 오류 코드 %s에서도 즉시 실패로 끝난다', async (failureCode) => {
    const calls = fake(() => ({ status: 'FAILED', failureCode, attempts: 5, nextAttemptAt: null, result: null }));
    await expect(pollAiAnalysis('failed', { schedule: [0, 0] })).rejects.toThrow('분석에 실패');
    expect(calls).toHaveLength(1);
  });
  it('SellerProduct → Product (null은 빈 값, 승인만 published, 반려 사유, version·심사 상태 보관)', () => {
    const p = sellerProductFromApi(dto({ status: 'REJECTED', version: 4, name: '상품', brandOrStore: '스토어', price: 1000, startsAt: '2030-01-01T00:00:00Z', reviewReason: '가격 오류',
      options: [{ id: 'o1', label: '크림 / S', initialQuantity: 5, reservedQuantity: 0, confirmedQuantity: 0, availableQuantity: 5, selections: {} }], optionDimensions: [{ name: '색상', values: ['크림', '네이비'] }], attributes: [{ name: '소재', value: '면' }] }));
    expect(p).toMatchObject({ id: 'p1', name: '상품', brand: '스토어', price: 1000, shipping: 0, published: false, rejectionReason: '가격 오류', version: 4, reviewStatus: 'REJECTED', startsAt: Date.parse('2030-01-01T00:00:00Z') });
    expect(p.options).toEqual([{ id: 'o1', name: '크림 / S', stock: 5 }]); expect(p.dimensions).toEqual([{ name: '색상', values: '크림, 네이비' }]); expect(p.extras).toEqual([{ key: '소재', value: '면' }]);
    expect(sellerProductFromApi(dto({ status: 'APPROVED' })).published).toBe(true);
    expect(sellerProductFromApi(dto({ status: 'IN_REVIEW', reviewReason: 'x' })).rejectionReason).toBeUndefined();
  });
  it('옵션 payload: 수량 0 조합 제외, 쓰이는 값만 차원으로, 서버 id만 유지, 옵션 없음은 기본', () => {
    const d: Draft = { ...blankDraft(), axes: { size: true, color: true }, colors: ['크림', '네이비'], sizes: ['S', 'M'], stock: { [optionKey('크림', 'S')]: 3, [optionKey('크림', 'M')]: 2, [optionKey('네이비', 'S')]: 0, [optionKey('네이비', 'M')]: 0 }, options: [{ id: 'srv-1', name: '크림 / S', stock: 3 }, { id: 'opt-크림 / M', name: '크림 / M', stock: 2 }] };
    const o = optionPayload(d);
    expect(o.variants).toEqual([{ id: 'srv-1', selections: { 색상: '크림', 사이즈: 'S' }, initialQuantity: 3 }, { selections: { 색상: '크림', 사이즈: 'M' }, initialQuantity: 2 }]);
    expect(o.dimensions).toEqual([{ name: '색상', values: ['크림'] }, { name: '사이즈', values: ['S', 'M'] }]);
    expect(optionPayload({ ...blankDraft(), axes: { size: false, color: false }, stock: { [optionKey('', '')]: 4 } })).toEqual({ dimensions: [{ name: '옵션', values: ['기본'] }], variants: [{ selections: { 옵션: '기본' }, initialQuantity: 4 }] });
  });
  it('기본 정보: URL은 고치지 않고 그대로, 빈 설명·서버 목록에 없는 카테고리는 보내지 않는다', () => {
    const d = { ...blankDraft(), name: ' 상품 ', originalUrl: ' https://coupang.com/p ', category: '패션 › 상의' };
    expect(basicInfoOf(d, ['의류'])).toMatchObject({ name: '상품', description: undefined, sourceUrl: 'https://coupang.com/p', category: undefined });
    expect(basicInfoOf({ ...d, category: '의류' }, ['의류']).category).toBe('의류');
  });
});

describe('상품 관리 API', () => {
  it('목록·초안·메타·집계·상세', async () => {
    const calls = fake(c => c.url.includes('registration-metadata') ? { categories: ['의류'], categoryCriteria: [] } : c.url.includes('sales-summary') ? { productCount: 1 }
      : c.method === 'POST' ? dto() : c.url.endsWith('/seller/products?size=100&status=DRAFT') ? { items: [{ id: 'p1', name: 'a', status: 'DRAFT', version: 1, startsAt: null, endsAt: null, createdAt: 'x', updatedAt: 'x', submittedAt: null }], page: 0, size: 100, totalElements: 1, totalPages: 1 } : dto());
    expect((await listSellerProducts('s1', { status: 'DRAFT' }))[0]).toMatchObject({ id: 'p1', sellerId: 's1', reviewStatus: 'DRAFT', version: 1 });
    expect((await createProductDraft()).version).toBe(0);
    await getRegistrationMetadata(); await getSalesSummary('2030-01'); await getSellerProduct('p1');
    expect(calls.map(sig)).toEqual(['GET /seller/products?size=100&status=DRAFT', 'POST /seller/products', 'GET /seller/products/registration-metadata', 'GET /seller/products/sales-summary?month=2030-01', 'GET /seller/products/p1']);
    expect(calls[1].body).toBeUndefined();
  });
  it('등록 6단계 + 심사 제출은 expectedVersion을 보낸다', async () => {
    const calls = fake(() => dto());
    await saveBasicInfo('p1', 0, { name: 'a' }); await saveDetails('p1', 1, { attributes: [] }); await saveOptions('p1', 2, { dimensions: [], variants: [] });
    await savePricingShipping('p1', 3, { price: 1 }); await saveSchedule('p1', 4, '2030-01-01T00:00:00.000Z'); await saveRegistrationFaqs('p1', 5, [{ question: 'q', answer: 'a' }]); await submitReview('p1', 6);
    expect(calls.map(sig)).toEqual(['PUT /seller/products/p1/registration/basic-info', 'PUT /seller/products/p1/registration/details', 'PUT /seller/products/p1/registration/options', 'PUT /seller/products/p1/registration/pricing-shipping', 'PUT /seller/products/p1/registration/schedule', 'PUT /seller/products/p1/registration/faqs', 'POST /seller/products/p1/review-submissions']);
    expect(calls.map(c => c.body.expectedVersion)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(calls[5].body.faqs).toEqual([{ question: 'q', answer: 'a', confirmed: true }]);
  });
  it('submitListing: 응답 version을 다음 단계에 이어 쓰고 마지막에 심사 제출', async () => {
    let v = 10;
    const calls = fake(c => (c.method === 'GET' ? dto({ version: v }) : dto({ version: ++v })));
    const d: Draft = { ...blankDraft(), name: '상품', price: 5000, shipping: 3000, dispatchDays: 2, maxPerAccount: 2, startsAt: '2030-01-01T10:00', axes: { size: true, color: false }, sizes: ['M'], stock: { [optionKey('', 'M')]: 5 } };
    const p = await submitListing(d, 'p1');
    expect(calls.map(sig)).toEqual(['GET /seller/products/p1', 'PUT /seller/products/p1/registration/basic-info', 'PUT /seller/products/p1/registration/details', 'PUT /seller/products/p1/registration/options', 'PUT /seller/products/p1/registration/pricing-shipping', 'PUT /seller/products/p1/registration/schedule', 'POST /seller/products/p1/review-submissions']);
    expect(calls.slice(1).map(c => c.body.expectedVersion)).toEqual([10, 11, 12, 13, 14, 15]);
    expect(calls[2].body.disposalReason).toBeUndefined(); // 비어 있으면 보내지 않는다(기본 문구 채우기 금지)
    expect(calls[4].body).toMatchObject({ price: 5000, shippingFee: 3000, dispatchBusinessDays: 2, perAccountLimit: 2 }); expect(calls[4].body.dispatchAddressId).toBeUndefined();
    expect(calls[5].body.startsAt).toBe(new Date('2030-01-01T10:00').toISOString()); expect(p.version).toBe(16);
  });
  it('submitListing: 수량이 없으면 옵션 단계에서 멈춘다', async () => {
    fake(() => dto());
    await expect(submitListing({ ...blankDraft(), axes: { size: false, color: false }, stock: {} }, 'p1')).rejects.toThrow('옵션별 한정 수량');
  });
  it('FAQ 개별: 추가·수정은 본문 faq, 삭제는 query expectedVersion', async () => {
    const calls = fake(() => dto());
    await addProductFaq('p1', 1, { question: 'q', answer: 'a', suggestionId: 's' }); await updateProductFaq('p1', 'f1', 2, { id: 'f1', question: 'q', answer: 'a' }); await deleteProductFaq('p1', 'f1', 3);
    expect(calls.map(sig)).toEqual(['POST /seller/products/p1/faqs', 'PUT /seller/products/p1/faqs/f1', 'DELETE /seller/products/p1/faqs/f1?expectedVersion=3']);
    expect(calls[0].body).toEqual({ expectedVersion: 1, faq: { question: 'q', answer: 'a', suggestionId: 's', confirmed: true } });
  });
  it('수정 심사: 이력은 배열, 제출은 원본 version', async () => {
    const calls = fake(c => (c.method === 'GET' ? [{ id: 'r1', status: 'IN_REVIEW' }] : c.method === 'POST' ? { id: 'r2', status: 'IN_REVIEW' } : null));
    expect(await listRevisions('p1')).toHaveLength(1);
    await submitRevision('p1', 7, { description: 'd', shippingFee: 0, price: 9000, startsAt: 'x' });
    expect(calls.map(sig)).toEqual(['GET /seller/products/p1/revisions', 'POST /seller/products/p1/revisions']); expect(calls[1].body).toEqual({ expectedVersion: 7, description: 'd', shippingFee: 0, price: 9000, startsAt: 'x' });
  });
  it('submitRevisionFromDraft: 편집 시작 때 version으로, 수정 심사 계약 필드만(가격 포함) 보낸다', async () => {
    let calls = fake(() => ({ id: 'r', status: 'IN_REVIEW' }));
    const d = { ...blankDraft(), editingVersion: 8, name: '이름', description: ' 설명 ', price: 12000, shipping: 3000, imageIds: ['a', 'b'], dispatchDays: 2, maxPerAccount: 3, shippingNotice: '안내', startsAt: '2030-01-01T10:00', dispatchAddressId: 'd1' };
    await submitRevisionFromDraft(d, 'p1');
    expect(calls.map(sig)).toEqual(['POST /seller/products/p1/revisions']); // 편집 시작 version이 있으면 다시 조회하지 않는다
    expect(calls[0].body).toEqual({ expectedVersion: 8, description: '설명', shippingFee: 3000, price: 12000, startsAt: new Date('2030-01-01T10:00').toISOString(), dispatchAddressId: 'd1' });
    calls = fake(c => (c.method === 'GET' ? dto({ version: 9, status: 'APPROVED' }) : { id: 'r', status: 'IN_REVIEW' }));
    await submitRevisionFromDraft({ ...d, editingVersion: undefined }, 'p1');
    expect(calls[1].body).toMatchObject({ expectedVersion: 9 }); // 예전 초안(version 없음)은 최신 version으로
  });
});

describe('이미지', () => {
  it('목록·열람 URL·순서·삭제', async () => {
    const calls = fake(c => (c.url.endsWith('/images') && c.method === 'GET' ? [{ id: 'i1' }] : c.url.includes('download-url') ? { downloadUrl: 'https://s3/i1', expiresAt: 'x' } : null));
    await listProductImages('p1'); expect(await getProductImageUrl('p1', 'i1')).toBe('https://s3/i1'); await reorderProductImages('p1', ['i2', 'i1'], 'i2'); await deleteProductImage('p1', 'i1');
    expect(calls.map(sig)).toEqual(['GET /seller/products/p1/images', 'GET /seller/products/p1/images/i1/download-url', 'PUT /seller/products/p1/images', 'DELETE /seller/products/p1/images/i1']);
    expect(calls[2].body).toEqual({ imageIds: ['i2', 'i1'], representativeId: 'i2' });
  });
  it('상세+이미지: 위치순 정렬, 열람 URL 매핑', async () => {
    fake(c => (c.url.endsWith('/images') ? [{ id: 'b', position: 1 }, { id: 'a', position: 0 }] : c.url.includes('download-url') ? { downloadUrl: `u-${c.url.split('/images/')[1].split('/')[0]}` } : dto({ status: 'APPROVED' })));
    const p = await getSellerProductWithImages('p1'); expect(p.images).toEqual(['u-a', 'u-b']); expect(p.imageIds).toEqual(['a', 'b']);
  });
  it('업로드: 권한 발급 → Authorization 없는 S3 PUT → 완료 확인', async () => {
    const calls = fake(c => (c.url.endsWith('image-uploads') ? { imageId: 'i1', uploadUrl: 'https://s3/put', contentType: 'image/png', sizeBytes: 3, expiresAt: 'x' } : c.url.includes('download-url') ? { downloadUrl: 'https://s3/get' } : { id: 'i1' }));
    const puts: { url: string; init?: RequestInit }[] = [];
    const r = await uploadProductImage('p1', new File(['abc'], 'a.png', { type: 'image/png' }), (async (u: RequestInfo | URL, init?: RequestInit) => { puts.push({ url: String(u), init }); return new Response(null, { status: 200 }); }) as typeof fetch);
    expect(r).toEqual({ id: 'i1', url: 'https://s3/get' });
    expect(calls.map(sig)).toEqual(['POST /seller/products/p1/image-uploads', 'POST /seller/products/p1/images/i1/completion', 'GET /seller/products/p1/images/i1/download-url']);
    expect(calls[0].body).toEqual({ contentType: 'image/png', sizeBytes: 3 });
    expect(puts[0].url).toBe('https://s3/put'); expect(puts[0].init?.method).toBe('PUT'); expect(new Headers(puts[0].init?.headers).get('Authorization')).toBeNull();
  });
  it('업로드: 형식·크기 검증, S3 실패 시 연결 해제', async () => {
    await expect(uploadProductImage('p1', new File(['a'], 'a.gif', { type: 'image/gif' }))).rejects.toThrow('JPG');
    const calls = fake(c => (c.url.endsWith('image-uploads') ? { imageId: 'i1', uploadUrl: 'https://s3/put' } : null));
    await expect(uploadProductImage('p1', new File(['abc'], 'a.png', { type: 'image/png' }), (async () => new Response(null, { status: 403 })) as typeof fetch)).rejects.toThrow('올리지 못했어요');
    expect(calls.map(sig)).toEqual(['POST /seller/products/p1/image-uploads', 'DELETE /seller/products/p1/images/i1']);
  });
});

describe('AI 분석', () => {
  it('요청(202)과 조회는 requestId 경로', async () => {
    const calls = fake(c => (c.method === 'POST' ? { requestId: 'r1', productId: 'p1', fingerprint: 'f', completed: false } : { requestId: 'r1', status: 'PENDING', result: null }));
    expect((await requestAiAnalysis('p1', 3)).requestId).toBe('r1'); await getAiAnalysis('r1');
    expect(calls.map(sig)).toEqual(['POST /seller/products/p1/ai-analyses', 'GET /ai/product-analyses/r1']); expect(calls[0].body).toEqual({ expectedVersion: 3 });
  });
  it('이전 계약 호환: failureCode 없는 PENDING, RUNNING, RETRY는 계속, COMPLETED면 결과, 끝내 안 오면 안내', async () => {
    let n = 0;
    fake(() => (++n < 4 ? { status: ['PENDING', 'RUNNING', 'RETRY'][n - 1], result: null } : { status: 'COMPLETED', result: { outcome: 'RECOMMENDED', recommendedCategory: 'CLOTHING', questions: [] } }));
    expect((await pollAiAnalysis('r1', { schedule: [0, 0, 0, 0] })).outcome).toBe('RECOMMENDED'); expect(n).toBe(4);
    fake(() => ({ status: 'RUNNING', result: null }));
    await expect(pollAiAnalysis('r1', { schedule: [0, 0] })).rejects.toThrow('지연');
  });
  const img = { id: 'i1', objectKey: 'k', contentType: 'image/png', sizeBytes: 100, position: 0, representative: true };
  it('analyzeDraft: 기본 정보 저장 → 요청(새 version) → 폴링, 코드는 점검 기준 이름으로', async () => {
    let saved = dto({ version: 5 });
    const calls = fake(c => c.url.includes('registration-metadata') ? { categories: ['의류'], categoryCriteria: [{ code: 'CLOTHING', name: '의류', checks: [] }] }
      : c.url.includes('/ai-analyses') ? { requestId: 'r1' } : c.url.includes('/ai/product-analyses/') ? { status: 'COMPLETED', result: { outcome: 'RECOMMENDED', recommendedCategory: 'CLOTHING', questions: [{ suggestionId: 's', checkCode: 'c', question: 'q', reason: 'r' }, { suggestionId: 's2', checkCode: null, question: 'q2', reason: 'r2', suggestedAnswer: ' 초안 ' }, { suggestionId: 's3', checkCode: null, question: 'q3', reason: 'r3', suggestedAnswer: null }] } }
      : c.url.endsWith('/images') ? [img] : c.method === 'PUT' ? (saved = dto({ version: 6, name: '상품', description: '설명', disposalReason: '재고' })) : saved);
    const r = await analyzeDraft({ ...blankDraft(), name: '상품', description: '설명', reason: '재고', images: ['x'] }, 'p1', { schedule: [0, 0, 0] });
    expect(r).toMatchObject({ outcome: 'RECOMMENDED', category: '의류' });
    // 예전 결과(checkCode 있음)와 새 결과(checkCode null, 예상 답변) 모두 칸과 묶지 않은 같은 모양의 질문이 된다
    expect(r.questions).toEqual([{ suggestionId: 's', question: 'q', reason: 'r' }, { suggestionId: 's2', question: 'q2', reason: 'r2', suggestedAnswer: '초안' }, { suggestionId: 's3', question: 'q3', reason: 'r3' }]);
    expect(calls.find(c => c.url.includes('basic-info'))!.body.expectedVersion).toBe(5); expect(calls.find(c => c.url.includes('/ai-analyses'))!.body.expectedVersion).toBe(6);
  });
  it('analyzeDraft: 서버 값과 같으면 기본 정보·상세를 다시 저장하지 않는다(재분석마다 version이 오르지 않게)', async () => {
    const calls = fake(c => c.url.includes('registration-metadata') ? { categories: ['의류'], categoryCriteria: [] }
      : c.url.includes('/ai-analyses') ? { requestId: 'r1' } : c.url.includes('/ai/product-analyses/') ? { status: 'COMPLETED', result: { outcome: 'NOT_APPLICABLE', recommendedCategory: null, questions: [] } }
      : c.url.endsWith('/images') ? [img] : dto({ version: 9, name: '상품', description: '설명', disposalReason: '재고 정리' }));
    await analyzeDraft({ ...blankDraft(), name: '상품', description: '설명', reason: '재고 정리', images: ['x'] }, 'p1', { schedule: [0, 0, 0] });
    expect(calls.filter(c => c.method === 'PUT')).toHaveLength(0);
    expect(calls.find(c => c.url.includes('/ai-analyses'))!.body.expectedVersion).toBe(9);
  });
  it('analyzeDraft: 요청 직전 서버 값이 조건에 안 맞으면 요청하지 않고 어느 칸인지 알려 준다', async () => {
    const calls = fake(c => c.url.includes('registration-metadata') ? { categories: [], categoryCriteria: [] } : c.url.endsWith('/images') ? [] : dto({ version: 9, name: '상품', description: '설명', disposalReason: '재고 정리' }));
    const e = await analyzeDraft({ ...blankDraft(), name: '상품', description: '설명', reason: '재고 정리', images: ['x'] }, 'p1').catch(x => x);
    expect(e).toBeInstanceOf(StageError); expect(Object.keys(e.fields)).toEqual(['images']);
    expect(calls.some(c => c.url.includes('/ai-analyses'))).toBe(false);
  });
  it('기본 정보 저장 400은 단계·칸 이름과 violations를 칸별로 준다', async () => {
    api.configure({ mock: false, fetch: (async (u: RequestInfo | URL, init?: RequestInit) => init?.method === 'PUT' ? new Response(JSON.stringify({ code: 'COMMON_INVALID_REQUEST', message: '요청 값을 확인해 주세요.', violations: [{ field: 'sourceUrl', message: '올바른 URL이 아닙니다' }] }), { status: 400, headers: { 'content-type': 'application/json' } }) : new Response(JSON.stringify({ success: true, data: String(u).includes('registration-metadata') ? { categories: [], categoryCriteria: [] } : dto({ version: 1 }) }), { headers: { 'content-type': 'application/json' } })) as typeof fetch });
    const e = await analyzeDraft({ ...blankDraft(), name: '상품', description: '설명', reason: '재고', images: ['x'], originalUrl: 'https://a.com' }, 'p1').catch(x => x);
    expect(e.message).toBe('기본 정보 저장 실패: 타 플랫폼 판매 URL — 올바른 URL이 아닙니다'); expect(e.fields).toEqual({ sourceUrl: '올바른 URL이 아닙니다' });
  });
  it('원본 URL 검사: http(s)로 시작, 띄어쓰기·줄바꿈 없음, 2000자 이하', () => {
    expect(sourceUrlProblem('https://shop.com/p/1')).toBeNull(); expect(sourceUrlProblem('')).toBeNull();
    expect(sourceUrlProblem('shop.com/p')).toContain('http'); expect(sourceUrlProblem('https://shop.com/a b')).toContain('띄어쓰기');
    expect(sourceUrlProblem('https://shop.com/\nx')).toContain('줄바꿈'); expect(sourceUrlProblem(`https://shop.com/${'a'.repeat(2000)}`)).toContain('2,000');
    expect(sourceUrlProblem('https://localhost')).toContain('형식');
  });
});

describe('문의 답변', () => {
  it('문의함 조회(items)와 답변 PUT(문의 version, publishToFaq)', async () => {
    const q = { id: 'q1', productId: 'p1', buyerId: 'b1', version: 2, question: '질문', answer: null, createdAt: '2030-01-01T00:00:00Z', answeredAt: null };
    const calls = fake(c => (c.method === 'GET' ? { items: [q], page: 0, size: 100, totalElements: 1, totalPages: 1 } : { ...q, version: 3, answer: '답' }));
    expect((await listSellerProductInquiries('s1', { unanswered: true }))[0]).toMatchObject({ id: 'q1', userId: 'b1', sellerId: 's1', productId: 'p1', kind: '상품 문의', version: 2, answer: undefined });
    const a = await answerProductInquiry('s1', 'p1', 'q1', { expectedVersion: 2, answer: '답', publishToFaq: true });
    expect(a).toMatchObject({ answer: '답', version: 3, public: true });
    expect(calls.map(sig)).toEqual(['GET /seller/products/inquiries?size=100&unanswered=true', 'PUT /seller/products/p1/inquiries/q1/answer']);
    expect(calls[1].body).toEqual({ publishToFaq: true, expectedVersion: 2, answer: '답' });
  });
});
describe('AI 분석 시작 조건', () => {
  const ok = { name: '상품', description: '새 상품', reason: '재고 정리', images: ['x'] };
  it('업로드 완료 사진 · 30MB 이하 · 상품명·설명·처분 사유 · DRAFT/REJECTED', () => {
    expect(analysisBlocker(ok)).toBeNull();
    expect(analysisBlocker(ok, 'REJECTED')).toBeNull();
    expect(analysisProblems({ ...ok, images: [] })).toHaveProperty('images');
    expect(analysisProblems({ ...ok, imageIds: [] })).toHaveProperty('images'); // 실제 모드: 완료 확인 전 사진은 세지 않는다
    expect(analysisProblems({ ...ok, imageSizes: [MAX_ANALYSIS_BYTES, 1] }).images).toContain('30MB');
    expect(analysisProblems({ ...ok, name: ' ', description: '', reason: '' })).toEqual({ name: expect.any(String), description: expect.any(String), disposalReason: expect.any(String) });
    expect(analysisProblems(ok, 'IN_REVIEW').state).toBe(PRODUCT_STATE_MESSAGE);
    expect(analysisProblems(ok, 'APPROVED')).toHaveProperty('state');
    // 2단계 판매 URL은 분석 입력이 아니다: 고치는 중인 값이어도 AI 분석(다시 분석)을 막지 않는다
    expect(analysisProblems({ ...ok, originalUrl: 'coupang' } as typeof ok)).toEqual({});
  });
});

describe('registration-metadata 카테고리', () => {
  const meta = { categories: ['의류 A', '의류 B', '문구 A'], categoryCriteria: [
    { code: 'CLOTHING_A_01', name: '의류 A', checks: [{ code: 'CLOTHING_A_01__CLOTHING_MATERIAL', question: '소재는?' }] },
    { code: 'CLOTHING_B_02', name: '의류 B', checks: [] }, { code: 'STATIONERY_A_01', name: '문구 A', checks: [] }] };
  it('추천 code → 이름 · 같은 대분류(code 접두사) 목록 · 이름이 같은 점검 기준', () => {
    expect(categoryForCode(meta, 'CLOTHING_B_02')).toBe('의류 B'); expect(categoryForCode(meta, 'FOOD_01')).toBe(''); expect(categoryForCode(meta, null)).toBe('');
    expect(categoriesForCode(meta, 'CLOTHING_B_02')).toEqual(['의류 A', '의류 B']); expect(categoriesForCode(meta, 'CLOTHING')).toEqual(['의류 A', '의류 B']); // 대분류 항목 code(접두사 그대로)도 같은 분류
    expect(criteriaFor(meta, '의류 A')?.code).toBe('CLOTHING_A_01'); expect(criteriaFor(meta, '의류')).toBeUndefined(); expect(criteriaFor(meta, '')).toBeUndefined();
  });
  it('mock 메타데이터는 categories와 같은 순서·개수', () => {
    expect(MOCK_REGISTRATION_METADATA.categoryCriteria.map(c => c.name)).toEqual(MOCK_REGISTRATION_METADATA.categories);
  });
});

describe('attributes 항목명', () => {
  it('check.code의 __ 뒤 key를 고정 표시명으로 바꾸고 모르는 key는 기타 정보', () => {
    expect(attributeName('CLOTHING_TSHIRT_01__CLOTHING_MATERIAL')).toBe('소재·혼용률');
    expect(attributeName('CLOTHING_MEASUREMENTS')).toBe('실측 사이즈'); // __ 없으면 code 전체
    expect(Object.keys(ATTRIBUTE_NAMES)).toHaveLength(16);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(attributeName('X__UNKNOWN_KEY')).toBe('기타 정보'); warn.mockRestore();
  });
  it('name ≤200 · value ≤4000', () => {
    expect(attributeProblem('소재', 'a'.repeat(4000))).toBeNull(); expect(attributeProblem('소재', 'a'.repeat(4001))).toMatch(/4,000자/); expect(attributeProblem('n'.repeat(201), 'v')).toMatch(/200자/);
  });
  it('배송 안내 글 조합', () => {
    expect(composeShippingNotice('CJ대한통운', '3000', '6000')).toBe('CJ대한통운 / 반품 배송비 3,000원 / 교환 배송비 6,000원');
    expect(composeShippingNotice('', '', '6000')).toBe('교환 배송비 6,000원'); expect(composeShippingNotice('', '', '')).toBe('');
  });
});

describe('심사 제출 전 검사', () => {
  const now = Date.parse('2030-01-01T00:00:00Z');
  const ok: Draft = { ...blankDraft(), name: '상품', description: '새 상품', reason: '재고 정리', images: ['x'], imageIds: ['i1'], category: '의류', originalUrl: 'https://coupang.com/p/1', price: 5000, shipping: 0, dispatchDays: 2, maxPerAccount: 1, startsAt: '2030-01-02T10:00', axes: { size: false, color: false }, stock: { [optionKey('', '')]: 3 } };
  const o = { categories: ['의류'], now, dispatch: true, return: true };
  it('모두 갖추면 통과(배송비 0 허용)', () => expect(listingProblems(ok, o)).toEqual({}));
  it('빠진 칸마다 문구, 화면 순서대로', () => {
    const f = listingProblems({ ...blankDraft(), imageIds: [], category: '패션', originalUrl: 'nope', price: 0, shipping: -1, dispatchDays: 0, maxPerAccount: 0, startsAt: '2029-12-31T10:00', axes: { size: false, color: false }, stock: {} }, { ...o, dispatch: false });
    expect(Object.keys(f)).toEqual(['images', 'name', 'description', 'disposalReason', 'category', 'sourceUrl', 'price', 'options', 'startsAt', 'dispatchDays', 'shipping', 'maxPerAccount', 'addresses']);
    expect(f.addresses).toBe('출고지를 등록해 주세요.');
  });
});

describe('서버 초안 저장과 삭제', () => {
  it('심사 요청 없이 모든 단계와 응답 version을 이어 저장한다', async () => {
    let version = 0;
    const calls = fake(c => dto({ version: c.method === 'PUT' ? ++version : version }));
    const draft = { ...blankDraft(), name: '임시 상품', noOptions: true, optionDims: [], stock: { '[]': 3 }, price: 12000, shipping: 3000, shippingNotice: '택배 안내' };
    const result = await saveProductDraft(draft, 'p1');
    expect(result.localOnly).toEqual([]);
    expect(calls.filter(c => c.method === 'PUT').map(c => c.url.split('/').at(-1))).toEqual(['basic-info', 'details', 'options', 'pricing-shipping', 'schedule', 'faqs']);
    expect(calls.filter(c => c.method === 'PUT').map(c => c.body.expectedVersion)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(calls.some(c => c.url.endsWith('review-submissions'))).toBe(false);
    await deleteProductDraft('p1'); expect(calls.at(-1)?.method).toBe('DELETE'); expect(calls.at(-1)?.url).toMatch(/seller\/products\/p1$/);
  });
  it('미완성 값 검증 실패 단계는 기기에 남길 목록으로 반환하고 나머지 단계는 저장한다', async () => {
    let version = 0;
    api.configure({ mock: false, fetch: (async (u, init) => String(u).endsWith('pricing-shipping') ? new Response(JSON.stringify({ code: 'COMMON_INVALID_REQUEST', message: '가격 필요' }), { status: 400 }) : new Response(JSON.stringify({ success: true, data: dto({ version: init?.method === 'PUT' ? ++version : version }) }), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch });
    const result = await saveProductDraft(blankDraft(), 'p1');
    expect(result.localOnly).toContain('가격과 배송'); expect(result.localOnly).toContain('미완성 옵션과 수량'); expect(result.product.version).toBeGreaterThan(1);
  });
  it('권한 오류와 상태 변경은 성공으로 처리하지 않는다', async () => {
    fake(() => dto({ status: 'REJECTED' })); await expect(saveProductDraft(blankDraft(), 'p1')).rejects.toThrow('작성 중인 상품만');
    api.configure({ mock: false, fetch: (async () => new Response(JSON.stringify({ code: 'PRODUCT_DRAFT_DELETE_NOT_ALLOWED', message: '작성 중인 상품만 삭제할 수 있어요.' }), { status: 409 })) as typeof fetch });
    await expect(deleteProductDraft('p1')).rejects.toMatchObject({ code: 'PRODUCT_DRAFT_DELETE_NOT_ALLOWED' });
  });
});
describe('관리 목록 대표 사진', () => {
  it('대표 사진의 열람 주소를 받고, 사진이 없으면 빈 문자열', async () => {
    const calls = fake(c => c.url.endsWith('/download-url') ? { downloadUrl: 'https://s3/b.jpg' } : c.url.includes('/p1/') ? [{ id: 'a', position: 0, representative: false }, { id: 'b', position: 1, representative: true }] : []);
    expect(await getRepresentativeImageUrl('p1')).toBe('https://s3/b.jpg');
    expect(calls.map(sig)).toEqual(['GET /seller/products/p1/images', 'GET /seller/products/p1/images/b/download-url']);
    expect(await getRepresentativeImageUrl('p2')).toBe('');
  });
});
