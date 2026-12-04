import type { Product } from '../domain';
import { saleState } from '../domain';

export const TEMPORARY_SOLD_OUT_NOTE = '결제 대기 중인 수량이 풀리면 다시 구매할 수 있어요';
/** 판매 중 남은 수량이 0이고 결제 대기 중인 수량(초기 - 확정 - 남은 수량)이 있으면 일시 품절로 본다. 확정 수량이 없는 응답은 단정하지 않는다. */
export function temporarySoldOut(p: Product, now: number): boolean {
  const stock = p.live;
  return saleState(p, now) === '판매 중' && !!stock
    && stock.available === 0 && stock.confirmed !== undefined
    && Math.max(0, stock.initial - stock.confirmed - stock.available) > 0;
}
