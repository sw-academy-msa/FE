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

it('마지막 15번째 조회가 종료 상태면 정상 완료한다', async () => {
  let count = 0;
  const deps = { cancelOrder: vi.fn().mockResolvedValue(dto('RELEASING_STOCK')), getCheckout: vi.fn(async () => dto(++count === 15 ? 'FAILED' : 'RELEASING_STOCK')), sleep: vi.fn() };
  await expect(cancelBeforePayment('o', vi.fn(), deps)).resolves.toBeUndefined(); expect(count).toBe(15);
});
it('응답이 없는 취소 요청은 제한시간 뒤 다시 시도할 수 있다', async () => {
  vi.useFakeTimers();
  const result = expect(cancelBeforePayment('o', vi.fn(), { cancelOrder: vi.fn(() => new Promise<OrderCommandDto>(() => {})), getCheckout: vi.fn(), sleep: vi.fn() })).rejects.toThrow('연결이 늦어지고');
  await vi.advanceTimersByTimeAsync(5000); await result; vi.useRealTimers();
});
