import { describe, expect, it } from 'vitest';
import { addCardsToDeck, addTag, recategorize, removeTag } from '../src/engine/bulk';
import { designCard, type CardTraits } from '../src/engine/designer';
import { STANDARD_RULES } from '../src/data/presets';
import type { Card, Deck } from '../src/engine/types';

const traits: CardTraits = { seed: 77, category: 'character', element: 'water', presence: 0.4, aggression: 0.5, uniqueness: 0.4, keywordHints: [], count: 1, tags: ['물'], name: '내 물개', flavor: '바다' };
const mine = (): Card => designCard(traits, {}, { id: 'card_b1', origin: { mode: 'formula', notes: [], aggression: 0.5, baseCost: 2, keywordCandidates: [], traits, opts: {} } });

describe('일괄 작업', () => {
  it('카테고리를 바꾸면 같은 공식으로 다시 계산하고 id·이름·태그는 그대로', () => {
    const c = { ...mine(), name: '고친 이름', tags: ['물', '바다'] };
    const s = recategorize(c, 'spell')!;
    expect(s.category).toBe('spell');
    expect(s.id).toBe('card_b1');
    expect(s.name).toBe('고친 이름');
    expect(s.tags).toEqual(['물', '바다']);
    expect(s.attack).toBe(0);
    expect(s.effects.length).toBeGreaterThan(0);
    expect(recategorize(s, 'beast')!.health).toBeGreaterThan(0);
    const old = { ...c, origin: undefined };
    expect(recategorize(old, 'spell')).toBeNull();
  });
  it('태그 추가·삭제는 중복 없이, 위험한 문자 제거', () => {
    const c = mine();
    expect(addTag(c, '<b>여름</b>').tags).toContain('b여름/b');
    expect(addTag(c, '물')).toBe(c);
    expect(removeTag(addTag(c, '여름'), '여름').tags).toEqual(c.tags);
  });
  it('덱에 넣을 때 같은 카드 제한과 장수를 지킨다', () => {
    const deck: Deck = { id: 'd', name: 'd', leaderId: 'x', secondary: null, cardIds: [], updatedAt: 0 };
    const c = mine();
    const leg = { ...mine(), id: 'card_leg', rarity: 'legendary' as const };
    const r1 = addCardsToDeck(deck, [c, leg], STANDARD_RULES);
    expect(r1.added).toBe(2);
    let d = r1.deck;
    for (let i = 0; i < STANDARD_RULES.copies; i++) d = addCardsToDeck(d, [c, leg], STANDARD_RULES).deck;
    const counts = d.cardIds.filter((x) => x === 'card_b1').length;
    expect(counts).toBe(STANDARD_RULES.copies);
    expect(d.cardIds.filter((x) => x === 'card_leg').length).toBe(1);
    const tight = addCardsToDeck(deck, [c, leg], { ...STANDARD_RULES, deckSize: 1 });
    expect(tight.added).toBe(1);
    expect(tight.full).toBe(1);
    expect(addCardsToDeck(deck, [c], { ...STANDARD_RULES, bannedCategories: ['character'] }).banned).toBe(1);
  });
});
