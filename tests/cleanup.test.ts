import { describe, expect, it } from 'vitest';
import { hamming, suggestCleanup, type CleanInput } from '../src/analysis/cleanup';
import { computeFeatures } from '../src/analysis/pixels';

const base = (key: string, over: Partial<CleanInput> = {}): CleanInput => ({ key, status: 'ready', hash: '0123456789abcdef', width: 1200, height: 900, brightness: 0.5, sharpness: 0.01, ...over });

describe('정리 제안', () => {
  it('해밍 거리', () => {
    expect(hamming('0000000000000000', '000000000000000f')).toBe(4);
    expect(hamming('ffff', 'ffff')).toBe(0);
  });
  it('중복은 가장 선명한 1장만 남기고, 연사는 촬영 시각이 가까울 때만', () => {
    const r = suggestCleanup([
      base('a', { sharpness: 0.002 }),
      base('b', { hash: '0123456789abcdee', sharpness: 0.02 }),
      base('c', { hash: 'f123456789abcd00', takenAt: 1000 }),
      base('d', { hash: 'f123456789ab0000', takenAt: 3000, sharpness: 0.005 }),
      base('e', { hash: 'ffffffff00000000' }),
    ]);
    expect(r.get('a')).toMatchObject({ reason: 'duplicate', keepKey: 'b' });
    expect(r.has('b')).toBe(false);
    expect(r.get('d')).toMatchObject({ reason: 'burst', keepKey: 'c' });
    expect(r.has('e')).toBe(false);
  });
  it('컬렉션에 있음·작음·흐림·어두움·밝음·처리 불가', () => {
    const r = suggestCleanup(
      [
        base('own', { hash: 'aaaaaaaaaaaaaaaa' }),
        base('small', { hash: '1111111111111111', width: 200 }),
        base('blur', { hash: '2222222222222222', sharpness: 0.00001 }),
        base('dark', { hash: '3333333333333333', brightness: 0.02 }),
        base('bright', { hash: '4444444444444444', brightness: 0.99 }),
        { key: 'bad', status: 'error' },
        { key: 'busy', status: 'analyzing' },
        base('saved', { status: 'saved', hash: '5555555555555555', width: 10 }),
      ],
      ['aaaaaaaaaaaaaaab'],
    );
    expect(r.get('own')?.reason).toBe('owned');
    expect(r.get('small')?.reason).toBe('small');
    expect(r.get('blur')?.reason).toBe('blurry');
    expect(r.get('dark')?.reason).toBe('dark');
    expect(r.get('bright')?.reason).toBe('bright');
    expect(r.get('bad')?.reason).toBe('unusable');
    expect(r.has('busy')).toBe(false);
    expect(r.has('saved')).toBe(false);
  });
  it('선명도: 흐린 이미지가 더 작다', () => {
    const w = 64, h = 64;
    const sharp = new Uint8ClampedArray(w * h * 4);
    const blur = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const v = (x >> 2) % 2 ? 255 : 0;
      const b = 128 + 20 * Math.sin(x / 10);
      sharp.set([v, v, v, 255], i);
      blur.set([b, b, b, 255], i);
    }
    expect(computeFeatures(sharp, w, h).sharpness!).toBeGreaterThan(0.01);
    expect(computeFeatures(blur, w, h).sharpness!).toBeLessThan(0.00025);
  });
});
