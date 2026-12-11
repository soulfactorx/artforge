import { describe, expect, it } from 'vitest';
import { albumDeck, validateDeck } from '../src/engine/deck';
import { CORE_RULES } from '../src/data/presets';
import { CORE_SAMPLE_CARDS } from '../src/data/coreSamples';
import { SAMPLE_LEADERS } from '../src/data/samples';
import { setDesignProfile } from '../src/engine/designer';

describe('앨범으로 덱 만들기', () => {
  setDesignProfile('core');
  const leader = SAMPLE_LEADERS.find((l) => l.id === 'leader_gardener') ?? SAMPLE_LEADERS[0];
  it('사진 카드 10장을 2장씩, 레전드는 1장만 넣고 20장 덱을 만든다', () => {
    const photos = CORE_SAMPLE_CARDS.slice(0, 14).map((c, i) => ({ ...c, id: `photo_${i}` }));
    const r = albumDeck(photos, CORE_SAMPLE_CARDS, leader, CORE_RULES, 7);
    expect(r.cards.length).toBe(20);
    expect(r.cards.filter((c) => c.rarity === 'legendary').length).toBeLessThanOrEqual(1);
    expect(r.used.length).toBeLessThanOrEqual(10);
    expect(r.aceId).toBeTruthy();
    expect(validateDeck(r.cards, leader, null, CORE_RULES).errors).toEqual([]);
  });
  it('사진이 적어도 기본 카드로 채운다', () => {
    const photos = CORE_SAMPLE_CARDS.slice(20, 25).map((c, i) => ({ ...c, id: `photo_${i}` }));
    const r = albumDeck(photos, CORE_SAMPLE_CARDS, leader, CORE_RULES, 3);
    expect(r.cards.length).toBe(20);
    expect(validateDeck(r.cards, leader, null, CORE_RULES).errors).toEqual([]);
  });
});
