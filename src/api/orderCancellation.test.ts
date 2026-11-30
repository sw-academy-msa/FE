import { describe, expect, it, vi } from 'vitest';
import { cancelBeforePayment } from './orderCancellation';
import { ApiError } from './client';
import type { OrderCommandDto } from './types';
const dto = (state: OrderCommandDto['state']) => ({ orderId: 'o', state } as OrderCommandDto);
describe('결제 전 취소', () => {
  it('접수 뒤 종료까지 원본을 확인한다', async () => {
    const update = vi.fn(), cancelOrder = vi.fn().mockResolvedValue(dto('RELEASING_STOCK')), getCheckout = vi.fn().mockResolvedValue(dto('FAILED'));
    await cancelBeforePayment('o', update, { cancelOrder, getCheckout, sleep: vi.fn() });
    expect(cancelOrder).toHaveBeenCalledOnce(); expect(getCheckout).toHaveBeenCalledOnce(); expect(update).toHaveBeenLastCalledWith(dto('FAILED'));
  });
  it('이전 서버의 404는 조용히 나가고 네트워크 오류는 다시 시도할 수 있다', async () => {
    const getCheckout = vi.fn(), cancelOrder = vi.fn().mockRejectedValue(new ApiError('', 404, 'NOT_FOUND'));
    await expect(cancelBeforePayment('o', vi.fn(), { cancelOrder, getCheckout, sleep: vi.fn() })).resolves.toBeUndefined();
    expect(getCheckout).not.toHaveBeenCalled();
    cancelOrder.mockRejectedValue(new Error('network'));
    await expect(cancelBeforePayment('o', vi.fn(), { cancelOrder, getCheckout, sleep: vi.fn() })).rejects.toThrow('network');
  });
  it('거절 시 최신 결제 상태를 반영한다', async () => {
    const update = vi.fn(), cancelOrder = vi.fn().mockRejectedValue(new ApiError('', 409, 'ORDER_STATE')), getCheckout = vi.fn().mockResolvedValue(dto('STARTING_PAYMENT'));
    await expect(cancelBeforePayment('o', update, { cancelOrder, getCheckout, sleep: vi.fn() })).rejects.toThrow('결제 상태');
    expect(update).toHaveBeenCalledWith(dto('STARTING_PAYMENT'));
  });
});
