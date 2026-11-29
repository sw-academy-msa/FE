import { describe, expect, it } from 'vitest';
import { geoErrorMessage, toPicked, withPostalCode } from './geo';

describe('현재 위치 → 주소', () => {
  it('도로명·우편번호·지번을 채운다', () => {
    expect(toPicked([{ road_address: { address_name: '서울 중구 세종대로 110', zone_no: '04524' }, address: { address_name: '서울 중구 태평로1가 31' } }]))
      .toEqual({ postalCode: '04524', roadAddress: '서울 중구 세종대로 110', jibunAddress: '서울 중구 태평로1가 31' });
  });
  it('도로명이 없으면 지번을 기본 주소로, 우편번호는 비운다', () => {
    expect(toPicked([{ road_address: null, address: { address_name: '강원 평창군 진부면 산1' } }])).toEqual({ postalCode: '', roadAddress: '강원 평창군 진부면 산1', jibunAddress: '강원 평창군 진부면 산1' });
  });
  it('우편번호가 있으면 주소 검색을 하지 않는다', async () => {
    const picked = { postalCode: '04524', roadAddress: '서울 중구 세종대로 110', jibunAddress: '서울 중구 태평로1가 31' };
    await expect(withPostalCode(picked, () => { throw new Error('호출하면 안 됨'); })).resolves.toBe(picked);
  });
  it('지번만 오면 주소 검색으로 우편번호와 도로명을 채운다', async () => {
    const search = async (q: string) => q === '서울 중구 태평로1가 31' ? [{ road_address: { address_name: '서울 중구 세종대로 110', zone_no: '04524' }, address: { address_name: '서울 중구 태평로1가 31' } }] : [];
    await expect(withPostalCode({ postalCode: '', roadAddress: '서울 중구 태평로1가 31', jibunAddress: '서울 중구 태평로1가 31' }, search))
      .resolves.toEqual({ postalCode: '04524', roadAddress: '서울 중구 세종대로 110', jibunAddress: '서울 중구 태평로1가 31' });
  });
  it('주소 검색으로도 우편번호가 없으면 주소 검색을 안내한다', async () => {
    await expect(withPostalCode({ postalCode: '', roadAddress: '강원 평창군 진부면 산1', jibunAddress: '강원 평창군 진부면 산1' }, async () => [{ road_address: null, address: { address_name: '강원 평창군 진부면 산1' } }])).rejects.toThrow('우편번호');
    await expect(withPostalCode({ postalCode: '', roadAddress: 'x', jibunAddress: 'x' }, () => Promise.reject(new Error('네트워크')))).rejects.toThrow('우편번호');
  });
  it('결과가 없으면 null', () => { expect(toPicked([])).toBeNull(); });
  it('권한 거부·시간 초과 문구', () => { expect(geoErrorMessage(1)).toContain('권한'); expect(geoErrorMessage(3)).toContain('시간'); });
});
