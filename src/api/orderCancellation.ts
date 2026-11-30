import { cancelOrder, getCheckout } from './orders';
import { isApiError } from './errors';
import type { OrderCommandDto } from './types';

/** 취소 접수와 반환 완료를 구분하며 오류 뒤 재요청도 서버의 멱등 계약을 사용합니다. */
export async function cancelBeforePayment(id: string, onUpdate: (d: OrderCommandDto) => void, deps = { cancelOrder, getCheckout, sleep: (ms: number) => new Promise(r => setTimeout(r, ms)) }): Promise<void> {
  let cur: OrderCommandDto;
  try { cur = await deps.cancelOrder(id); }
  catch (e) {
    if (isApiError(e) && e.status === 404) return; // 이전 서버는 기존 이탈 동작을 유지합니다.
    if (isApiError(e) && e.status === 409) {
      try { onUpdate(await deps.getCheckout(id)); } catch { /* 원래 거절 사유를 표시합니다. */ }
      throw new Error('결제가 이미 진행 중이거나 취소할 수 없는 주문이에요. 결제 상태를 확인해 주세요.');
    }
    throw e;
  }
  onUpdate(cur);
  for (let i = 0; i < 15; i++) {
    if (cur.state === 'FAILED' || cur.state === 'EXPIRED') return;
    if (cur.state !== 'RELEASING_STOCK') throw new Error('결제 상태를 확인해 주세요.');
    await deps.sleep(1000);
    cur = await deps.getCheckout(id); onUpdate(cur);
  }
  throw new Error('취소 처리에 시간이 걸리고 있어요. 다시 시도해 주세요.');
}
