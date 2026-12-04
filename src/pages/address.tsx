import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChevronDown, Info, LocateFixed, MapPin, Search, X } from 'lucide-react';
import { ErrorBox, Header, Toggle, useLeaveGuard, useToast, Spinner } from '../components/ui';
import { activeUser } from '../domain';
import type { Address } from '../domain';
import { mutate, useStore } from '../store';
import { errorMessage, listAddresses, saveAddress } from '../api';
import { currentAddress } from '../geo';
import type { AddressBody, SavedAddress } from '../api';

/* ── 배송지 데이터: 실제 모드는 API, mock 모드는 localStorage 목업 (src/api/addresses.ts) ── */
export type { SavedAddress } from '../api/addresses';
export { listAddresses, saveAddress, setDefaultAddress, deleteAddress } from '../api/addresses';
export const DELIVERY_MEMOS = ['문 앞에 놓아주세요', '경비실에 맡겨주세요', '배송 전 연락 부탁드려요'];
export const toAddress = (a: SavedAddress): Address => ({ name: a.recipientName, phone: a.recipientPhone, address: a.roadAddress, detail: a.detailAddress, request: a.deliveryMemo, postalCode: a.postalCode });
export const addressLine = (a: SavedAddress) => `${a.postalCode ? `[${a.postalCode}] ` : ''}${a.roadAddress}${a.detailAddress ? `, ${a.detailAddress}` : ''}`;

/* ── 주소 검색 → 폼 복귀 시 선택 값 전달 ───────────────────────────────────────────── */
const DRAFT_KEY = 'stockdrop:address-form';
const PICK_KEY = 'stockdrop:address-pick';
/** 주소 검색에서 고른 값(우편번호·도로명 주소)을 한 번 꺼낸다 */
export function takeAddressPick(): { postalCode: string; roadAddress: string; jibunAddress?: string } | null { try { const v = JSON.parse(sessionStorage.getItem(PICK_KEY) || 'null'); sessionStorage.removeItem(PICK_KEY); return v; } catch { return null; } }
type FormValue = AddressBody & { makeDefault: boolean };
const emptyForm: FormValue = { label: '', recipientName: '', recipientPhone: '', postalCode: '', roadAddress: '', detailAddress: '', deliveryMemo: '', makeDefault: true };

/** 배송지 수정 / 새 배송지 입력 — Figma "배송지 수정", "새 배송지 입력" (같은 폼을 빈 상태로 재사용) */
export function AddressFormPage() {
  const { id } = useParams(); const isNew = !id; const s = useStore(); const user = activeUser(s);
  const navigate = useNavigate(); const location = useLocation(); const [params] = useSearchParams(); const toast = useToast();
  const returnTo = params.get('returnTo') || '/addresses';
  // 마이페이지 목록에서 왔으면 주소 검색·저장 뒤 뒤로 돌아가, 입력 화면과 목록이 기록에 두 번 쌓이지 않게 한다
  const fromList = (location.state as { fromList?: boolean } | null)?.fromList;
  const [value, setValue] = useState<FormValue>(emptyForm); const [ready, setReady] = useState(false); const [jibun, setJibun] = useState(''); const [focusDetail, setFocusDetail] = useState(false); const detailRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState(''); const [loadError, setLoadError] = useState(''); const [busy, setBusy] = useState(false);
  const draftKey = `${DRAFT_KEY}:${location.pathname}`;
  // 작성 중 판단의 처음 값: 새 배송지는 빈 값, 수정은 서버 값. 주소 검색을 다녀왔으면(보관한 입력이 있으면) 이미 작성 중이다
  const [original, setOriginal] = useState<string | null>(null);
  const leave = useLeaveGuard(ready && original !== null && JSON.stringify(value) !== original);

  useEffect(() => {
    let alive = true;
    (async () => {
      let base: FormValue = emptyForm, fromDraft = false;
      try { const draft = JSON.parse(sessionStorage.getItem(draftKey) || 'null'); if (draft) { base = draft; fromDraft = true; } } catch { /* 새로 시작 */ }
      if (base === emptyForm && id) {
        try { const found = (await listAddresses()).find(a => a.addressId === id); if (found) { const { addressId: _i, defaultAddress, ...rest } = found; base = { ...rest, makeDefault: defaultAddress }; } }
        catch (e) { if (alive) { setLoadError(errorMessage(e)); setReady(true); } return; }
      }
      const start = fromDraft ? '' : JSON.stringify(base);
      try { const pick = JSON.parse(sessionStorage.getItem(PICK_KEY) || 'null'); if (pick) { base = { ...base, postalCode: pick.postalCode, roadAddress: pick.roadAddress }; if (alive) { setJibun(pick.jibunAddress ?? ''); setFocusDetail(true); } sessionStorage.removeItem(PICK_KEY); } } catch { /* 선택 값 없음 */ }
      sessionStorage.removeItem(draftKey);
      if (alive) { setValue(base); setOriginal(start); setReady(true); }
    })();
    return () => { alive = false; };
  }, [id]);

  // 주소를 고르고 돌아오면 상세 주소부터 입력하게 한다(저장은 사용자가 직접)
  useEffect(() => { if (ready && focusDetail) { detailRef.current?.focus(); setFocusDetail(false); } }, [ready, focusDetail]);
  const set = (patch: Partial<FormValue>) => { setError(''); setValue(v => ({ ...v, ...patch })); };
  const valid = value.recipientName.trim() && value.recipientPhone.trim() && /^\d{5}$/.test(value.postalCode.trim()) && value.roadAddress.trim() && value.detailAddress.trim();
  function openSearch() { sessionStorage.setItem(draftKey, JSON.stringify(value)); navigate(`/address-search?${fromList ? 'back=1&' : ''}returnTo=${encodeURIComponent(location.pathname + location.search)}`); }
  async function submit() {
    // 화면 위쪽 칸부터 빠진 것을 알려 준다
    if (!value.recipientName.trim()) { setError('받는 분 이름을 입력해 주세요.'); return; }
    if (!value.recipientPhone.trim()) { setError('연락처를 입력해 주세요.'); return; }
    if (!/^\d{5}$/.test(value.postalCode.trim()) || !value.roadAddress.trim()) { setError('주소 검색으로 주소를 선택해 주세요.'); return; }
    if (!valid) { setError('상세 주소를 입력해 주세요.'); return; }
    setBusy(true);
    try {
      const { makeDefault: wantDefault, ...body } = value;
      const makeDefault = wantDefault || (isNew && !(await listAddresses()).length); // 첫 배송지는 기본 배송지
      const saved = await saveAddress(id ?? null, { ...body, label: body.label.trim() || '배송지' }, makeDefault);
      if (saved.defaultAddress || returnTo.startsWith('/checkout')) mutate(state => { state.addresses[user.id] = toAddress(saved); });
      toast('배송지를 저장했어요.'); leave.allowLeave(); if (fromList) navigate(-1); else navigate(returnTo, { replace: true });
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  const input = (key: keyof AddressBody, label: string, placeholder: string, extra: Record<string, unknown> = {}) => <input aria-label={label} className="field-line" value={value[key]} placeholder={placeholder} onChange={e => set({ [key]: e.target.value } as Partial<FormValue>)} {...extra}/>;
  const labelRow = (text: string, required = false) => <p className="mb-1 text-body font-bold">{text}{required && <span className="ml-1.5 text-footnote font-normal text-meta">· 필수</span>}</p>;

  return <div className="flex min-h-[calc(100dvh-44px)] flex-col">
    <Header title={isNew ? '새 배송지 추가' : '배송지 수정'} bare/>
    {(location.state as { reason?: string } | null)?.reason === 'checkout' && <p className="mb-4 rounded-element bg-blue-soft p-3 text-label leading-relaxed">구매하려면 배송지가 필요해요. 배송지를 저장하면 고른 수량으로 바로 재고 확보를 이어서 진행해요.</p>}
    {ready && loadError && <div className="space-y-2 py-4"><ErrorBox message={loadError}/><button type="button" onClick={() => navigate(0)} className="h-11 w-full rounded-element border border-border text-callout font-bold">다시 시도</button></div>}
    {!ready && <div role="status" aria-label="불러오는 중이에요" className="grid place-items-center py-8"><Spinner/></div>}
    {ready && !loadError && <form className="flex flex-1 flex-col" onSubmit={e => { e.preventDefault(); void submit(); }}>
      <div className="space-y-6.5">
        <div>{labelRow('배송지명')}{input('label', '배송지명', '예: 집, 회사')}</div>
        <div>{labelRow('받는 분', true)}{input('recipientName', '받는 분', '이름을 입력해 주세요')}</div>
        <div>{labelRow('연락처', true)}{input('recipientPhone', '연락처', "'-' 없이 숫자만 입력", { type: 'tel', inputMode: 'numeric' })}</div>
        <div>{labelRow('주소', true)}<div className="space-y-2">
          <div className="flex items-center gap-3">{input('postalCode', '우편번호', '우편번호', { readOnly: true, onClick: openSearch })}<button type="button" onClick={openSearch} className="h-10 shrink-0 rounded-element border border-border px-3.5 text-label font-bold">주소 검색</button></div>
          <input aria-label="기본 주소" className="field-line text-aux!" value={value.roadAddress} placeholder="기본 주소" readOnly onClick={openSearch}/>
          {jibun && jibun !== value.roadAddress && <p className="mt-1 text-label text-meta">지번 {jibun}</p>}
          {input('detailAddress', '상세 주소', '상세 주소를 입력해 주세요', { ref: detailRef })}</div>
        </div>
        <div>{labelRow('배송 요청사항')}
          <label className="relative block"><select aria-label="배송 요청사항" className={`field-line appearance-none pr-8 ${value.deliveryMemo ? '' : 'text-placeholder'}`} value={value.deliveryMemo} onChange={e => set({ deliveryMemo: e.target.value })}><option value="">요청사항을 선택해 주세요</option>{DELIVERY_MEMOS.map(m => <option key={m} value={m}>{m}</option>)}{value.deliveryMemo && !DELIVERY_MEMOS.includes(value.deliveryMemo) && <option value={value.deliveryMemo}>{value.deliveryMemo}</option>}</select><ChevronDown size={18} className="pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 text-muted"/></label>
        </div>
        <div className="flex items-center justify-between gap-4 rounded-element bg-infobar px-4 py-4">
          <div><p className="text-callout font-bold">기본 배송지로 설정</p><p className="mt-1 text-label text-aux">주문 시 이 배송지가 자동으로 선택돼요</p></div>
          <Toggle label="기본 배송지로 설정" checked={value.makeDefault} onChange={makeDefault => set({ makeDefault })}/>
        </div>
        {isNew && <p className="text-label text-meta">저장하면 이 화면을 연 곳(결제 또는 배송지 관리)으로 돌아가요.</p>}
        <ErrorBox message={error}/>
      </div>
      <div className="mt-auto pt-8"><button type="submit" disabled={busy} className={`flex h-12 w-full items-center justify-center rounded-element text-subhead font-bold ${valid ? 'bg-ink text-white' : 'bg-soft-btn text-placeholder'}`}>{busy ? '저장 중…' : '저장하기'}</button></div>
    </form>}
  </div>;
}

/* ── 주소 검색 — Figma "주소 검색", "주소 검색 결과 없음". Daum 우편번호를 화면 안에 embed ─── */
// 카카오 우편번호 스크립트(t1.kakaocdn.net)도 전역 이름은 daum.Postcode 그대로다
declare global { interface Window { daum?: { Postcode: new (options: Record<string, unknown>) => { embed: (el: HTMLElement, options?: Record<string, unknown>) => void } } } }
const TIPS: [string, string, string][] = [['도로명 + 건물번호', '와우산로 94', '테헤란로 152'], ['동·읍·면 + 지번', '서교동 338-1', '역삼동 737'], ['건물명·아파트명', '강남파이낸스센터', '판교 푸르지오']];
export function AddressSearchPage() {
  const navigate = useNavigate(); const [params] = useSearchParams();
  const returnTo = params.get('returnTo') || '/addresses/new';
  // back=1: 원래 입력 화면으로 뒤로 돌아가 같은 화면이 기록에 두 번 쌓이지 않게 한다(앞 기록이 없으면 returnTo로)
  const finish = () => params.get('back') === '1' && window.history.state?.idx > 0 ? navigate(-1) : navigate(returnTo, { replace: true });
  const [query, setQuery] = useState(''); const [searched, setSearched] = useState(''); const [count, setCount] = useState<number | null>(null);
  const [unavailable, setUnavailable] = useState(false); const [locating, setLocating] = useState(false); const [geoError, setGeoError] = useState('');
  const frame = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!searched || !frame.current) return;
    const node = frame.current; node.innerHTML = '';
    if (!window.daum?.Postcode) { setUnavailable(true); return; }
    setUnavailable(false); setCount(null);
    new window.daum.Postcode({
      width: '100%', height: '100%', hideMapBtn: true, hideEngBtn: true, autoMappingRoad: true,
      onsearch: (data: { q: string; count: number }) => { setSearched(data.q); setQuery(data.q); setCount(data.count); },
      oncomplete: (data: { zonecode: string; roadAddress: string; jibunAddress: string; buildingName?: string }) => {
        sessionStorage.setItem(PICK_KEY, JSON.stringify({ postalCode: data.zonecode, roadAddress: data.roadAddress || data.jibunAddress, jibunAddress: data.jibunAddress }));
        finish();
      },
    }).embed(node, { q: searched, autoClose: false });
  }, [searched]);

  const run = (q: string) => { const v = q.trim(); if (!v) return; setQuery(v); setSearched(v); };
  const empty = !!searched && (count === 0 || unavailable);

  return <div className="space-y-4">
    <Header title="주소 검색" bare/>
    {/* 검색 뒤에는 카카오 검색 결과 창의 검색칸을 쓴다(검색칸이 두 개 겹치지 않게). 결과가 없을 때만 우리 검색칸을 다시 보여 준다 */}
    {(!searched || empty) && <form onSubmit={e => { e.preventDefault(); run(query); }}>
      {searched
        ? <label className="flex h-14 items-center gap-2.5 rounded-inner bg-soft px-4"><Search size={20} className="shrink-0 text-meta"/><input aria-label="주소 검색" value={query} onChange={e => setQuery(e.target.value)} className="min-w-0 flex-1 bg-transparent text-subhead outline-none"/><button type="button" aria-label="검색어 지우기" onClick={() => { setQuery(''); setSearched(''); setCount(null); }}><X size={16} className="text-meta"/></button></label>
        : <label className="flex h-14 items-center gap-2.5 rounded-inner bg-soft px-4 shadow-[inset_0_0_0_1.5px_var(--sd-color-ink)]"><Search size={20} className="shrink-0 text-ink"/><input aria-label="주소 검색" value={query} onChange={e => setQuery(e.target.value)} placeholder="도로명, 건물명 또는 지번으로 검색" className="min-w-0 flex-1 bg-transparent text-subhead outline-none placeholder:text-placeholder" autoFocus/></label>}
    </form>}
    {!searched && <button type="button" disabled={locating} onClick={async () => { setLocating(true); setGeoError(''); try { sessionStorage.setItem(PICK_KEY, JSON.stringify(await currentAddress())); finish(); } catch (e) { setGeoError((e as Error).message); } finally { setLocating(false); } }} className="press flex h-13.5 w-full items-center justify-center gap-2 rounded-inner bg-info-soft text-callout font-bold text-ink disabled:opacity-60"><LocateFixed size={18}/>{locating ? '현재 위치를 찾는 중…' : '현재 위치로 주소 찾기'}</button>}
    {!searched && <ErrorBox message={geoError}/>}
    {searched && <div ref={frame} aria-label="주소 검색 결과" className={empty ? 'hidden' : 'h-[calc(100dvh-150px)] w-full'}/>}
    {empty && <div className="space-y-8 pt-8">
      <div className="flex flex-col items-center text-center"><span className="grid h-11 w-11 place-items-center rounded-full bg-soft"><MapPin size={20} className="text-meta"/></span><p className="mt-4 text-subhead font-bold">'{searched}' 검색 결과가 없어요</p><p className="mt-2 px-2 text-body leading-relaxed text-aux">결과가 없으면 띄어쓰기를 바꾸거나 건물번호를 빼고 검색해 보세요.</p></div>
      <div className="space-y-3 rounded-card bg-soft p-4.5"><p className="text-title font-extrabold">이렇게 검색해 보세요</p>{TIPS.map(([label, example]) => <div key={label} className="flex items-center justify-between text-label"><span className="text-aux">{label}</span><button type="button" onClick={() => run(example)}>{example}</button></div>)}</div>
    </div>}
    {!searched && <>
      <div className="-mx-4 h-2 bg-divider"/>
      <section className="space-y-4 pt-2">
        <p className="text-subhead font-bold">이렇게 검색해 보세요</p>
        {TIPS.map(([label, a, b], i) => <div key={label} className={`space-y-2.5 pb-4 ${i < TIPS.length - 1 ? 'border-b border-divider' : ''}`}>
          <p className="text-callout font-bold">{label}</p>
          <div className="flex items-center gap-2"><span className="text-label text-meta">예)</span>{[a, b].map(x => <button type="button" key={x} onClick={() => run(x)} className="rounded-inner bg-soft px-2.5 py-1 text-label text-aux">{x}</button>)}</div>
        </div>)}
        <p className="flex items-start gap-1.5 text-label text-meta"><Info size={14} className="mt-0.5 shrink-0"/>결과가 없으면 띄어쓰기를 바꾸거나 건물번호를 빼고 검색해 보세요.</p>
      </section>
    </>}
  </div>;
}
