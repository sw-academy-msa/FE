import { describe, expect, it } from 'vitest';
import { SALE_MINUTES, saleTime, saleTimes } from './saleSchedule';

describe('판매 시작 5분 간격', () => {
  it('하루의 288개 시간과 12개 분을 제공한다', () => {
    expect(saleTimes('2030-01-02', new Date('2030-01-01T10:00').getTime())).toHaveLength(288);
    expect(SALE_MINUTES).toEqual(['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55']);
  });
  it('현재와 지난 칸은 제외하고 다음 5분 칸부터 고른다', () => {
    const now = new Date('2030-01-02T10:02:30').getTime();
    expect(saleTimes('2030-01-02', now)[0]).toBe('10:05');
    expect(saleTime('2030-01-02', '10:00', now)).toBe('10:05');
    expect(saleTime('2030-01-02', '10:15', now)).toBe('10:15');
    expect(saleTimes('2030-01-02', new Date('2030-01-02T10:05').getTime())[0]).toBe('10:10');
  });
  it('자정 경계와 날짜 변경 및 옛 분 값을 처리한다', () => {
    const now = new Date('2030-01-02T23:57').getTime();
    expect(saleTimes('2030-01-02', now)).toEqual([]);
    expect(saleTime('2030-01-02', '23:55', now)).toBe('');
    expect(saleTime('2030-01-03', '00:01', now)).toBe('00:00');
    expect(saleTimes('2030-01-01', now)).toEqual([]);
  });
});
