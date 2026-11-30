import { useState } from 'react';
import { BottomSheet, Button, ErrorBox } from './ui';

/** 기존 이탈 guard와 토스 취소 귀환에서 함께 쓰는 단일 확인 시트입니다. */
export function OrderCancellationSheet({ onCancel, onStay, onCheck, retryAllowed = true, closeOnBack }: { retryAllowed?: boolean; /** 이동 차단(useBlocker)으로 띄울 때는 false. 라우터가 되돌리는 기록을 뒤로 가기로 오해해 바로 닫히지 않게 한다 */ closeOnBack?: boolean; onCancel: () => Promise<void>; onStay: () => void; onCheck: () => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function cancel() {
    if (busy) return;
    setBusy(true); setError('');
    try { await onCancel(); } catch (e) { setError(e instanceof Error ? e.message : '다시 시도해 주세요.'); } finally { setBusy(false); }
  }
  return <BottomSheet closeDisabled={busy} closeOnBack={closeOnBack} title="주문을 취소하고 나갈까요?" onClose={() => { if (!busy) onStay(); }}>
    <p className="muted mb-4 text-body">잡아 둔 수량과 쿠폰이 바로 돌아가요.</p>
    <ErrorBox message={error}/>
    {busy && <p role="status" className="mb-3 text-label">취소하고 있어요</p>}
    <div className="flex flex-col gap-2">
      <Button outline className="w-full" disabled={busy} onClick={retryAllowed ? onStay : onCheck}>{retryAllowed ? '이어서 결제하기' : '결제 상태 확인'}</Button>
      {retryAllowed && <Button className="w-full" disabled={busy} onClick={() => void cancel()}>{error ? '다시 시도' : '주문 취소하고 나가기'}</Button>}
      {error && retryAllowed && <Button outline className="w-full" onClick={onCheck}>결제 상태 확인</Button>}
    </div>
  </BottomSheet>;
}
