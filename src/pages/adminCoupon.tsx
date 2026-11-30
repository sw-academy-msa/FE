/**
 * 운영자 마이페이지 '쿠폰 관리'(시안 20 tbEWq, 20-1 lLrFb). 기존 메뉴 아래에 펼치는 묶음 하나만 더한다.
 * 플래그(features.ts MEMBERSHIP_COUPON)가 꺼져 있으면 아무것도 그리지 않는다.
 * 캠페인(CLAIM, TARGETED, MEMBER)과 쿠폰 정의를 만들고, 캠페인 활성화와 일시정지, 발급 내역(통계), 정의 종료를 한다.
 */
import { useState } from 'react';
import type { ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Badge, Button, Chip, ErrorBox, Field, InfoRow, LiveStatus, Modal, Toggle, useToast } from '../components/ui';
import { useApi } from '../api/hooks';
import type { AsyncState } from '../api/hooks';
import { couponConditionLabel, couponDiscountLabel } from '../api/coupons';
import type { CampaignDto, CouponDefinitionDto } from '../api/coupons';
import { activateCampaign, adminActionError, adminCouponError, campaignRequest, campaignStatusLabel, createCampaign, createCouponDefinition, DEFAULT_DEFINITION, definitionRequest, definitionsFor, definitionStatusLabel, getCampaignStats, KIND_FULL, KIND_LABEL, listCampaigns, listCouponDefinitions, localInput, pauseCampaign, retireCouponDefinition, RULE_LABEL, RULES } from '../api/adminCoupons';
import type { CampaignForm, CampaignKind, DefinitionForm } from '../api/adminCoupons';
import { sendCampaignNotification } from '../api/adminCoupons';
import { isArchivedCampaign, replacesPausedCampaign } from '../api/adminCoupons';
import { MEMBERSHIP_COUPON } from '../features';
import { activeUser, money } from '../domain';
import type { Product } from '../domain';
import { useStore } from '../store';
import { listAdminProductReviews, listAdminApplications, mergeAdminApplications, useLive } from '../api';
import { AdminReviewThumbnail } from '../components/AdminReviewThumbnail';
import { ymd } from './membershipCoupon';

const period = (a: string, b: string) => `${ymd(a)} – ${ymd(b)}`;
const claimHint = (productId?: string | null) => productId
  ? '이 상품에서만 쓰는 쿠폰이에요. 만든 뒤 상품 링크를 복사해 공유하면 링크로 들어온 구매자가 받아요. 상품 전용 쿠폰은 알림 보내기를 쓸 수 없어요.'
  : '구매자가 직접 받는 쿠폰이에요. 상품 링크에 ?campaign=코드를 붙여 공유하거나, 만든 뒤 [알림 보내기]로 광고 수신 동의 구매자에게 알림을 보낼 수 있어요.';
const shortPeriod = (a: string, b: string) => `${ymd(a).slice(5)}–${ymd(b).slice(5)}`;
const won = (n: number | null | undefined) => (n == null ? '-' : money(n));

/** 운영자 마이페이지 메뉴 끝에 붙는 '쿠폰 관리' 펼침 행 */
export function AdminCouponSection() {
  const [open, setOpen] = useState(false);
  if (!MEMBERSHIP_COUPON) return null;
  return <>
    <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)} className="divider flex min-h-13 w-full items-center gap-3 text-left">
      <span className={`min-w-0 flex-1 text-body ${open ? 'font-bold' : ''}`}>쿠폰 관리</span>
      {open ? <ChevronUp size={17} className="muted"/> : <ChevronDown size={17} className="muted"/>}
    </button>
    {open && <AdminCoupons/>}
  </>;
}

function AdminCoupons() {
  const [tab, setTab] = useState<'campaigns' | 'definitions'>('campaigns');
  const campaigns = useApi(listCampaigns, []), defs = useApi(listCouponDefinitions, []);
  const [sheet, setSheet] = useState<'' | 'campaign' | 'definition'>('');
  const list = tab === 'campaigns' ? campaigns : defs;
  return <div className="pb-2 pt-4">
    <div className="flex gap-2"><Chip selected={tab === 'campaigns'} onClick={() => setTab('campaigns')}>캠페인</Chip><Chip selected={tab === 'definitions'} onClick={() => setTab('definitions')}>쿠폰 정의</Chip></div>
    <div className="mt-2">
      <LiveStatus state={list}/>
      {tab === 'campaigns' && campaigns.data && (campaigns.data.length ? [...campaigns.data].sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt)).map(c => <CampaignItem key={c.id} campaign={c} onChanged={campaigns.reload}/>) : <p className="muted py-6 text-center text-label">아직 만든 캠페인이 없어요.</p>)}
      {tab === 'definitions' && defs.data && (defs.data.length ? defs.data.map(d => <DefinitionItem key={d.id} definition={d} campaigns={campaigns.data} onChanged={defs.reload}/>) : <p className="muted py-6 text-center text-label">아직 만든 쿠폰 정의가 없어요.</p>)}
    </div>
    <Button className="mt-4 w-full" onClick={() => setSheet(tab === 'campaigns' ? 'campaign' : 'definition')}>{tab === 'campaigns' ? '캠페인 만들기' : '쿠폰 정의 만들기'}</Button>
    <p className="muted mt-3 text-caption leading-relaxed">일시정지, 활성화, 정의 종료는 영향 설명이 있는 확인 시트를 거쳐요.</p>
    {sheet === 'definition' && <DefinitionSheet onClose={() => setSheet('')} onCreated={() => { defs.reload(); setTab('definitions'); }}/>}
    {sheet === 'campaign' && <CampaignSheet definitions={defs.data ?? []} campaigns={campaigns} definitionsLoading={defs.loading} onClose={() => setSheet('')} onCreated={() => { campaigns.reload(); setTab('campaigns'); }}/>}
  </div>;
}

/** 펼침 목록 한 줄: 제목 + 배지, 요약 줄, 펼친 상세 */
function ItemRow({ title, badge, live, lines, open, onToggle, children }: { title: string; badge: string; live: boolean; lines: ReactNode[]; open: boolean; onToggle: () => void; children: ReactNode }) {
  return <div className="divider py-4">
    <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full items-start gap-3 text-left">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2"><p className="break-all text-callout font-bold">{title}</p><Badge live={live}>{badge}</Badge></div>
        {lines.map((l, i) => <p key={i} className={`mt-1 ${i === 0 ? 'muted text-footnote' : 'text-label'}`}>{l}</p>)}
      </div>
      {open ? <ChevronUp size={17} className="muted mt-1 shrink-0"/> : <ChevronDown size={17} className="muted mt-1 shrink-0"/>}
    </button>
    {open && <div className="mt-3 rounded-inner bg-soft p-3.5">{children}</div>}
  </div>;
}

function CampaignItem({ campaign: c, onChanged }: { campaign: CampaignDto; onChanged: () => void }) {
  const toast = useToast();
  const link = `https://stockdrop.cloud/#/product/${c.productId}?campaign=${c.code}`;
  const [notify, setNotify] = useState(false), [sent, setSent] = useState(false);
  const [open, setOpen] = useState(false), [confirm, setConfirm] = useState(false), [stats, setStats] = useState(false);
  const archived = isArchivedCampaign(c);
  const [label, live] = archived ? ['보관', false] : campaignStatusLabel(c.status);
  const active = c.status === 'ACTIVE';
  return <ItemRow title={c.code} badge={label} live={live} open={open} onToggle={() => setOpen(v => !v)}
    lines={[`${KIND_FULL[c.kind] ?? c.kind} · ${shortPeriod(c.startsAt, c.endsAt)}${c.demo ? ' · 시연용' : ''}`, `발급 ${c.issuedCount.toLocaleString('ko-KR')} / 예산 ${c.totalBudget.toLocaleString('ko-KR')}`]}>
    <InfoRow label="캠페인 코드" value={<span className="break-all">{c.code}</span>}/>
    <InfoRow label="종류" value={KIND_FULL[c.kind] ?? c.kind}/>
    <InfoRow label="1인 한도" value="1장"/>
    <InfoRow label="기간" value={period(c.startsAt, c.endsAt)}/>
    <InfoRow label="시연용" value={c.demo ? '예' : '아니요'}/>
    {c.kind === 'CLAIM' && c.productId && <div className="mt-3"><p className="break-all text-label">{link}</p><Button outline className="mt-2 w-full" onClick={async () => { try { await navigator.clipboard.writeText(link); toast('링크를 복사했어요.'); } catch { toast('주소를 선택해 복사해 주세요.'); } }}>링크 복사</Button></div>}
    {c.kind === 'CLAIM' && !c.productId && <Button outline className="mt-3 w-full" disabled={sent || !!c.notificationSentAt || !active || Date.parse(c.startsAt) > Date.now() || Date.parse(c.endsAt) <= Date.now() || c.issuedCount >= c.totalBudget} onClick={() => setNotify(true)}>{sent || c.notificationSentAt ? '알림 보냄' : '알림 보내기'}</Button>}
    {notify && <ConfirmSheet title="쿠폰 알림을 보낼까요?" action="알림 보내기" done="알림 발송을 요청했어요."
      run={() => sendCampaignNotification(c.id)} onClose={() => setNotify(false)} onDone={() => { setSent(true); onChanged(); }}>
      광고성 정보 수신에 동의한 구매자에게 쿠폰 받기 알림을 보내요. 같은 캠페인의 알림은 한 번만 보낼 수 있어요.
    </ConfirmSheet>}
    <div className="mt-3 flex gap-2">
      {(!archived || active) && <Button outline className="flex-1" onClick={() => setConfirm(true)}>{active ? '일시정지' : '활성화'}</Button>}
      <Button outline className="flex-1" onClick={() => setStats(true)}>발급 내역</Button>
    </div>
    {confirm && <ConfirmSheet title={active ? '캠페인을 일시정지할까요?' : '캠페인을 활성화할까요?'} action={active ? '일시정지' : '활성화'} done={active ? '일시정지했어요.' : '활성화했어요.'}
      run={() => active ? pauseCampaign(c.id) : activateCampaign(c.id)} onClose={() => setConfirm(false)} onDone={onChanged}>
      {active ? <>새 발급을 멈춰요. 이미 받은 쿠폰은 그대로 쓸 수 있어요. 다시 활성화하면 발급을 이어 가요.</>
        : <>발급 기간({period(c.startsAt, c.endsAt)}) 안에서 발급을 시작해요. {c.kind === 'CLAIM' ? claimHint(c.productId) : c.kind === 'MEMBER' ? '멤버십 결제가 되면 회원에게 자동으로 발급돼요.' : 'AI 대상 이벤트가 오면 맞춤 쿠폰을 발급해요.'}</>}
    </ConfirmSheet>}
    {stats && <StatsSheet campaign={c} onClose={() => setStats(false)}/>}
  </ItemRow>;
}

function StatsSheet({ campaign: c, onClose }: { campaign: CampaignDto; onClose: () => void }) {
  const st = useApi(sig => getCampaignStats(c.id, sig), [c.id]);
  return <Modal title="발급 내역" onClose={onClose}>
    <p className="muted mb-3 break-all text-label">{c.code} · {KIND_LABEL[c.kind as CampaignKind] ?? c.kind}</p>
    <LiveStatus state={st}/>
    {st.data && <div className="divider pb-3">
      <InfoRow label="예산" value={`${c.totalBudget.toLocaleString('ko-KR')}장`}/>
      <InfoRow label="발급" value={`${st.data.issued.toLocaleString('ko-KR')}장`}/>
      <InfoRow label="사용" value={`${st.data.used.toLocaleString('ko-KR')}장`}/>
      <InfoRow label="사용 취소로 돌려줌" value={`${st.data.released.toLocaleString('ko-KR')}장`}/>
      <InfoRow label="만료" value={`${st.data.expired.toLocaleString('ko-KR')}장`}/>
      <InfoRow label="할인 합계" value={money(st.data.discountTotal)} strong/>
    </div>}
    <p className="muted mt-3 text-caption leading-relaxed">받은 사람별 목록은 제공하지 않아요. 할인 합계는 플랫폼이 부담한 쿠폰 할인이에요.</p>
    <Button outline closeSheet className="mt-4 w-full">닫기</Button>
  </Modal>;
}

function DefinitionItem({ definition: d, campaigns, onChanged }: { definition: CouponDefinitionDto; campaigns: CampaignDto[] | undefined; onChanged: () => void }) {
  const [open, setOpen] = useState(false), [confirm, setConfirm] = useState(false);
  const [label, live] = definitionStatusLabel(d.status);
  return <ItemRow title={d.name} badge={label} live={live} open={open} onToggle={() => setOpen(v => !v)}
    lines={[`${couponDiscountLabel(d)} · ${couponConditionLabel(d)}`, `버전 ${d.version}`]}>
    <InfoRow label="할인" value={couponDiscountLabel(d)}/>
    {d.discountType === 'RATE' && <InfoRow label="최대 할인" value={won(d.maxDiscount)}/>}
    <InfoRow label="최소 상품 금액" value={won(d.minItemsAmount)}/>
    <InfoRow label="적용 범위" value={d.scope === 'PRODUCT' ? '특정 상품' : '전체 상품'}/>
    {d.status === 'ACTIVE' && <Button outline className="mt-3 w-full" onClick={() => setConfirm(true)}>정의 종료</Button>}
    {confirm && <ConfirmSheet title="쿠폰 정의를 종료할까요?" action="종료" done="정의를 종료했어요." run={() => retireCouponDefinition(d.id)} onClose={() => setConfirm(false)} onDone={onChanged}>
      <span className="block">되돌릴 수 없고, 이 정의를 쓰는 캠페인에서는 쿠폰이 더 나가지 않아요. 이미 발급한 쿠폰의 조건은 그대로 남아요.</span>
      <span className="mt-3 block font-semibold">이 정의를 쓰는 진행 중 캠페인</span>
      {campaigns?.filter(c => c.status === 'ACTIVE' && c.definitionId === d.id).map(c => <span key={c.id} className="mt-1 block break-all">{c.code}</span>)}
      {!campaigns || campaigns.some(c => c.status === 'ACTIVE' && !c.definitionId)
        ? <span className="mt-2 block">연결된 진행 중 캠페인을 모두 확인할 수 없어요. 캠페인 목록을 확인해 주세요.</span>
        : !campaigns.some(c => c.status === 'ACTIVE' && c.definitionId === d.id) && <span className="mt-1 block">진행 중인 캠페인이 없어요.</span>}
    </ConfirmSheet>}
  </ItemRow>;
}

/** 영향 설명이 있는 확인 시트. 실패는 시트 안과 토스트로 알리고 시트는 남긴다 */
function ConfirmSheet({ title, action, done, run, onClose, onDone, children }: { title: string; action: string; done: string; run: () => Promise<unknown>; onClose: () => void; onDone: () => void; children: ReactNode }) {
  const toast = useToast(); const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const go = async () => { if (busy) return; setError(''); setBusy(true); try { await run(); toast(done); onDone(); onClose(); } catch (e) { const message = adminActionError(e); setError(message); toast(message); } finally { setBusy(false); } };
  return <Modal title={title} onClose={onClose}>
    <p className="muted text-body leading-relaxed">{children}</p>
    <ErrorBox message={error}/>
    <div className="mt-5 flex gap-2"><Button outline closeSheet className="flex-1">취소</Button><Button className="flex-1" disabled={busy} onClick={() => void go()}>{busy ? '처리 중…' : action}</Button></div>
  </Modal>;
}

/* ── 입력 칸 ── */
function UnitInput({ label, value, onChange, unit, placeholder, error, numeric = true, readOnly = false }: { label: string; value: string; onChange: (v: string) => void; unit?: string; placeholder?: string; error?: string; numeric?: boolean; readOnly?: boolean }) {
  return <label className={`flex h-12 items-center gap-2 border-b ${error ? 'border-red' : 'border-line'}`}>
    <input aria-label={label} readOnly={readOnly} inputMode={numeric ? 'numeric' : undefined} className="min-w-0 flex-1 bg-transparent text-headline outline-none placeholder:text-placeholder" value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)}/>
    {unit && <span className="shrink-0 text-callout text-aux">{unit}</span>}
  </label>;
}
const amountText = (v: string) => { const d = v.replace(/[^\d]/g, '').slice(0, 12); return d ? Number(d).toLocaleString('ko-KR') : ''; };
const DateInput = ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => <input aria-label={label} type="datetime-local" className="field" value={value} onChange={e => onChange(e.target.value)}/>;

function DefinitionSheet({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<DefinitionForm>(DEFAULT_DEFINITION), [errors, setErrors] = useState<Record<string, string>>({}), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  const set = (v: Partial<DefinitionForm>) => { setF(x => ({ ...x, ...v })); setErrors(e => { const n = { ...e }; for (const k of Object.keys(v)) { delete n[k]; delete n[k === 'rate' ? 'rateBps' : k === 'validDays' ? 'validMinutes' : k === 'noticeHours' ? 'noticeLeadMinutes' : k]; } return n; }); };
  const submit = async () => {
    if (busy) return; setMessage('');
    const r = definitionRequest(f); setErrors(r.errors); if (!r.body) return;
    setBusy(true);
    try { await createCouponDefinition(r.body); toast('쿠폰 정의를 만들었어요.'); onCreated(); onClose(); }
    catch (e) { const x = adminCouponError(e, 'definition'); setErrors(x.fields); setMessage(x.message); }
    finally { setBusy(false); }
  };
  return <Modal title="쿠폰 정의 만들기" onClose={onClose}>
    <div className="space-y-5">
      <Field label="이름" required error={errors.name}><UnitInput label="이름" numeric={false} value={f.name} onChange={v => set({ name: v.slice(0, 60) })} placeholder="예: 회원 전용 3,000원 쿠폰" error={errors.name}/></Field>
      <Field label="할인 방식"><div className="flex gap-2"><Chip selected={f.discountType === 'AMOUNT'} onClick={() => set({ discountType: 'AMOUNT' })}>정액</Chip><Chip selected={f.discountType === 'RATE'} onClick={() => set({ discountType: 'RATE' })}>정률</Chip></div></Field>
      {f.discountType === 'AMOUNT'
        ? <Field label="할인 금액" required error={errors.amount}><UnitInput label="할인 금액" unit="원" value={amountText(f.amount)} onChange={v => set({ amount: v })} placeholder="3,000" error={errors.amount}/></Field>
        : <div className="grid grid-cols-2 gap-3">
          <Field label="할인율" required error={errors.rateBps}><UnitInput label="할인율" unit="%" value={f.rate} onChange={v => set({ rate: v.replace(/[^\d.]/g, '').slice(0, 6) })} placeholder="10" error={errors.rateBps}/></Field>
          <Field label="최대 할인" required error={errors.maxDiscount}><UnitInput label="최대 할인" unit="원" value={amountText(f.maxDiscount)} onChange={v => set({ maxDiscount: v })} placeholder="3,000" error={errors.maxDiscount}/></Field>
        </div>}
      <Field label="최소 상품 금액" hint="비우면 0원으로 저장돼요." error={errors.minItemsAmount}><UnitInput label="최소 상품 금액" unit="원" value={amountText(f.minItemsAmount)} onChange={v => set({ minItemsAmount: v })} placeholder="0" error={errors.minItemsAmount}/></Field>
      <Field label="적용 범위" hint={f.scope === 'ALL' ? '전체 상품 받기형과 회원 쿠폰 캠페인에 써요.' : '상품 전용 받기형 또는 맞춤형 캠페인에 써요.'}><div className="flex gap-2"><Chip selected={f.scope === 'ALL'} onClick={() => set({ scope: 'ALL' })}>전체 상품</Chip><Chip selected={f.scope === 'PRODUCT'} onClick={() => set({ scope: 'PRODUCT' })}>특정 상품</Chip></div></Field>
      <Field label="사용 기간"><div className="flex gap-2"><Chip selected={f.validityMode === 'FIXED'} onClick={() => set({ validityMode: 'FIXED' })}>고정 기간</Chip><Chip selected={f.validityMode === 'RELATIVE'} onClick={() => set({ validityMode: 'RELATIVE' })}>발급 후 기간</Chip></div></Field>
      {f.validityMode === 'RELATIVE'
        ? <Field label="발급 후" hint="분 단위로 바꿔서 저장해요." error={errors.validMinutes}><UnitInput label="발급 후 사용 기간" unit="일" value={f.validDays} onChange={v => set({ validDays: v.replace(/[^\d]/g, '').slice(0, 4) })} placeholder="30" error={errors.validMinutes}/></Field>
        : <>
          <Field label="사용 시작" required error={errors.validFrom}><DateInput label="사용 시작" value={f.validFrom} onChange={v => set({ validFrom: v })}/></Field>
          <Field label="사용 끝" required error={errors.validUntil}><DateInput label="사용 끝" value={f.validUntil} onChange={v => set({ validUntil: v })}/></Field>
        </>}
      <Field label="만료 알림" error={errors.noticeLeadMinutes}><UnitInput label="만료 알림" unit="시간 전" value={f.noticeHours} onChange={v => set({ noticeHours: v.replace(/[^\d]/g, '').slice(0, 4) })} placeholder="비우면 24시간 전" error={errors.noticeLeadMinutes}/></Field>
      <p className="muted text-caption leading-relaxed">한 번 만든 정의는 고치지 않아요. 조건을 바꾸려면 종료하고 새로 만들어요.</p>
      <ErrorBox message={message}/>
      <div className="space-y-2"><Button className="w-full" disabled={busy} onClick={() => void submit()}>{busy ? '만드는 중…' : '만들기'}</Button><Button outline closeSheet className="w-full">취소</Button></div>
    </div>
  </Modal>;
}

const KINDS: CampaignKind[] = ['CLAIM', 'TARGETED', 'MEMBER'];
function CampaignSheet({ definitions, campaigns, definitionsLoading, onClose, onCreated }: { definitions: CouponDefinitionDto[]; campaigns: AsyncState<CampaignDto[]>; definitionsLoading: boolean; onClose: () => void; onCreated: () => void }) {
  const toast = useToast();
  const [pickProduct, setPickProduct] = useState(false), [product, setProduct] = useState<Product>();
  const [f, setF] = useState<CampaignForm>(() => { const now = Date.now(); return { kind: 'CLAIM', definitionId: '', ruleCode: '', code: '', totalBudget: '', startsAt: localInput(now), endsAt: localInput(now + 30 * 86_400_000), demo: false }; });
  const [errors, setErrors] = useState<Record<string, string>>({}), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  const set = (v: Partial<CampaignForm>) => {
    const codeChanged = 'kind' in v || 'ruleCode' in v || 'demo' in v;
    setF(x => {
      const next = { ...x, ...v };
      if ('kind' in v) { next.demo = false; next.productId = ''; }
      if (next.kind === 'TARGETED') next.code = next.ruleCode ? next.ruleCode + (next.demo ? '_DEMO' : '_NORMAL') : '';
      else if ('kind' in v) next.code = '';
      return next;
    });
    setErrors(e => { const n = { ...e }; for (const k of Object.keys(v)) delete n[k]; if (codeChanged) delete n.code; return n; });
  };
  const options = definitionsFor(f.kind, definitions, f.productId);
  const campaignsReady = campaigns.data !== undefined && !campaigns.loading && !campaigns.error;
  const radio = (on: boolean) => <span className={`mt-0.5 h-4 w-4 shrink-0 rounded-full border-2 ${on ? 'border-ink bg-ink' : 'border-line'}`}/>;
  const submit = async () => {
    if (busy) return; setMessage('');
    if (f.kind === 'TARGETED' && !campaignsReady) return;
    const r = campaignRequest(f, definitions); setErrors(r.errors); if (!r.body) return;
    setBusy(true);
    try { await createCampaign(r.body); toast('캠페인을 만들었어요. 활성화하면 발급을 시작해요.'); onCreated(); onClose(); }
    catch (e) { const x = adminCouponError(e, 'campaign', f.kind); setErrors(x.fields); setMessage(x.message); }
    finally { setBusy(false); }
  };
  return <Modal title={pickProduct ? '적용 상품 고르기' : '캠페인 만들기'} onClose={onClose}>
    {pickProduct ? <CampaignProductPicker onClose={() => setPickProduct(false)} onSelect={p => { setProduct(p); set({ productId: p.id, definitionId: '' }); setPickProduct(false); }}/> : <div className="space-y-5">
      <Field label="종류" hint={f.kind === 'CLAIM' ? claimHint(f.productId) : f.kind === 'MEMBER' ? '멤버십 결제가 될 때마다 회원에게 자동으로 발급돼요.' : 'AI 대상 이벤트(규칙)가 오면 그 상품용 쿠폰을 발급해요.'}>
        <div className="flex flex-wrap gap-2">{KINDS.map(k => <Chip key={k} selected={f.kind === k} onClick={() => set({ kind: k, definitionId: '', ruleCode: k === 'TARGETED' ? f.ruleCode : '' })}>{KIND_LABEL[k]}</Chip>)}</div>
      </Field>
      {f.kind === 'CLAIM' && <Field label="적용 상품" hint="선택하지 않으면 전체 상품에서 쓸 수 있어요.">
        <Button outline className="w-full" onClick={() => setPickProduct(true)}>{f.productId ? product?.name || f.productId : '상품 고르기'}</Button>
        {f.productId && <Button outline className="mt-2 w-full" onClick={() => { set({ productId: '', definitionId: '' }); setProduct(undefined); }}>선택 해제</Button>}
      </Field>}
      <Field label="쿠폰 정의" required error={errors.definitionId}>
        {definitionsLoading ? <p className="muted py-3 text-label">불러오는 중이에요…</p> : options.length
          ? <div role="radiogroup" aria-label="쿠폰 정의">{options.map(d => <button key={d.id} type="button" role="radio" aria-checked={f.definitionId === d.id} onClick={() => set({ definitionId: d.id })} className="divider flex w-full items-start gap-3 py-3 text-left">{radio(f.definitionId === d.id)}<div className="min-w-0 flex-1"><p className="break-all text-body font-semibold">{d.name} · {couponDiscountLabel(d)}</p><p className="muted mt-1 text-footnote">{couponConditionLabel(d)} · 버전 {d.version}</p></div></button>)}</div>
          : <p className="muted py-3 text-label leading-relaxed">{f.kind === 'TARGETED' || f.productId ? '특정 상품' : '전체 상품'} 범위의 사용 중인 정의가 없어요. 쿠폰 정의 탭에서 먼저 만들어 주세요.</p>}
      </Field>
      {f.kind === 'TARGETED' && <Field label="맞춤 규칙" required error={errors.ruleCode}><div className="flex flex-wrap gap-2">{RULES.map(r => <Chip key={r} selected={f.ruleCode === r} onClick={() => set({ ruleCode: r })}>{RULE_LABEL[r]}</Chip>)}</div></Field>}
      <Field label="캠페인 코드" required hint={f.kind === 'TARGETED' ? '맞춤형은 AI가 이 코드로 쿠폰을 요청해서 자동으로 정해져요.' : '영문 대문자, 숫자, 밑줄(_) 40자까지. 받기형은 링크에 그대로 써요.'} error={errors.code}><UnitInput label="캠페인 코드" numeric={false} readOnly={f.kind === 'TARGETED'} value={f.code} onChange={v => set({ code: v.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 40) })} placeholder={f.kind === 'MEMBER' ? '예: MEMBER_MONTHLY' : f.kind === 'TARGETED' ? '예: SALE_OPEN_DEMO' : '예: WELCOME_1000'} error={errors.code}/></Field>
      <Field label="예산" required hint="발급할 총 장수예요. 1인 한도는 1장이에요." error={errors.totalBudget}><UnitInput label="예산" unit="장" value={amountText(f.totalBudget)} onChange={v => set({ totalBudget: v })} placeholder="1,000" error={errors.totalBudget}/></Field>
      <Field label="시작" required error={errors.startsAt}><DateInput label="캠페인 시작" value={f.startsAt} onChange={v => set({ startsAt: v })}/></Field>
      <Field label="끝" required error={errors.endsAt}><DateInput label="캠페인 끝" value={f.endsAt} onChange={v => set({ endsAt: v })}/></Field>
      {f.kind === 'TARGETED' && <div className="flex items-center justify-between gap-4"><div><p className="text-body">시연용</p><p className="muted mt-1 text-caption leading-relaxed">켜면 시연 이벤트와 허용된 시연 계정에만 발급돼요.</p></div><Toggle label="시연용" checked={f.demo} onChange={v => set({ demo: v })}/></div>}
      <p className="muted text-caption leading-relaxed">만들면 준비 상태예요. 목록에서 활성화해야 발급을 시작해요.</p>
      {f.kind === 'TARGETED' && !campaignsReady && <div><p className="muted text-label">기존 캠페인 확인이 끝나야 만들 수 있어요.</p><LiveStatus state={campaigns}/></div>}
      {campaignsReady && replacesPausedCampaign(f, campaigns.data ?? []) && <p role="status" className="rounded-inner bg-soft p-3.5 text-label leading-relaxed">기존 캠페인은 보관되고 새 캠페인으로 바뀌어요. 이미 발급한 쿠폰과 발급 내역은 그대로 남아요.</p>}
      <ErrorBox message={message}/>
      <div className="space-y-2"><Button className="w-full" disabled={busy || (f.kind === 'TARGETED' && !campaignsReady)} onClick={() => void submit()}>{busy ? '만드는 중…' : '만들기'}</Button><Button outline closeSheet className="w-full">취소</Button></div>
    </div>}
  </Modal>;
}

/** 승인 상품 목록과 기존 썸네일을 적용 상품 선택에도 사용합니다. */
function CampaignProductPicker({ onClose, onSelect }: { onClose: () => void; onSelect: (p: Product) => void }) {
  const s = useStore(), user = activeUser(s);
  const products = useApi(sig => listAdminProductReviews('APPROVED', sig), []);
  useLive(sig => listAdminApplications({ status: 'APPROVED' }, sig), mergeAdminApplications, []);
  const [search, setSearch] = useState('');
  const rows = (products.data ?? []).filter(p => p.endsAt > Date.now() && !p.soldOutAt && (!p.listQuantity || p.listQuantity.total > p.listQuantity.sold) && p.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  return <>
    <input aria-label="상품명 검색" placeholder="상품명 검색" className="field mb-3" value={search} onChange={e => setSearch(e.target.value)}/>
    <LiveStatus state={products}/>
    {rows.map(p => { const seller = s.applications.find(a => a.userId === p.sellerId && a.status === 'approved'); return <button key={p.id} type="button" className="divider flex w-full gap-3 py-3 text-left" onClick={() => onSelect(p)}>
      <AdminReviewThumbnail accountId={user.id} productId={p.id} name={p.name} mockSrc={p.images[0]}/>
      <span className="min-w-0 flex-1"><span className="block text-body font-bold">{p.name}</span><span className="muted mt-1 block text-label">{seller?.displayName || seller?.name || s.users.find(u => u.id === p.sellerId)?.name || p.sellerId}</span><span className="muted block text-caption">{p.startsAt > Date.now() ? '판매 예정' : '판매 중'}</span></span>
    </button>; })}
    {!products.loading && !products.error && !rows.length && <p className="muted py-5 text-center text-label">고를 수 있는 상품이 없어요.</p>}
    <Button outline onClick={onClose} className="mt-3 w-full">닫기</Button>
  </>;
}
