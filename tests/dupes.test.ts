import { describe, expect, it } from 'vitest';
import { closestPhoto, findDupGroups, hamming, photoHashOf } from '../src/forge/dupes';
import type { Hero } from '../src/game/types';

const h = (hash: string, n: number, extra: Partial<Hero> = {}) => ({ id: `p_${hash}_${n}`, source: 'photo', name: `h${n}`, createdAt: n, ...extra }) as Hero;

describe('중복 사진', () => {
  it('해시와 거리', () => {
    expect(photoHashOf(h('00000000000000ff', 1))).toBe('00000000000000ff');
    expect(photoHashOf({ id: 's_x', source: 'sample' } as Hero)).toBeNull();
    expect(hamming('00000000000000ff', '000000000000000f')).toBe(4);
    expect(hamming('ffffffffffffffff', '0000000000000000')).toBe(64);
  });
  it('묶음과 남길 카드', () => {
    const list = [h('aaaaaaaaaaaaaaaa', 1), h('aaaaaaaaaaaaaaab', 2, { aiModel: 'm' }), h('5555555555555555', 3), h('aaaaaaaaaaaaaaaa', 4)];
    const g = findDupGroups(list, 4);
    expect(g).toHaveLength(1);
    expect(g[0].heroes.map((x) => x.name)).toEqual(['h1', 'h2', 'h4']);
    expect(g[0].keepId).toBe(list[1].id); // AI 해석한 카드 우선
    expect(findDupGroups(list, 4, (id) => id === list[3].id)[0].keepId).toBe(list[3].id); // 팀에 든 카드 최우선
    expect(closestPhoto('5555555555555554', list, 4)?.hero.name).toBe('h3');
    expect(closestPhoto('0f0f0f0f0f0f0f0f', list, 4)).toBeNull();
  });
});
