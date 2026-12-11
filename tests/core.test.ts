import { describe, expect, it } from 'vitest';
import { CORE_SAMPLE_CARDS, STARTER_DECKS } from '../src/data/coreSamples';
import { CORE_RULES } from '../src/data/presets';
import { checkBudget, isUnit } from '../src/engine/budget';
import { validateDeck } from '../src/engine/deck';
import { SAMPLE_LEADERS } from '../src/data/samples';
import { CORE_ACTIONS, CORE_KEYWORDS } from '../src/engine/designer';

describe('설계 2.0 샘플', () => {
  it('60장, 코어 키워드·행동만, 예산 공식을 지킨다', () => {
    expect(CORE_SAMPLE_CARDS.length).toBe(60);
    expect(new Set(CORE_SAMPLE_CARDS.map((c) => c.id)).size).toBe(60);
    for (const c of CORE_SAMPLE_CARDS) {
      const r = checkBudget(c);
      expect(r.problems, c.name).toEqual([]);
      for (const k of c.keywords) expect(CORE_KEYWORDS, c.name).toContain(k);
      for (const e of c.effects) {
        expect(CORE_ACTIONS, c.name).toContain(e.action);
        expect(['play', 'death'], c.name).toContain(e.trigger);
      }
      expect(['common', 'rare', 'legendary']).toContain(c.rarity);
      expect(c.element).not.toBe('steel');
      expect(c.tags.length).toBeLessThanOrEqual(2);
      if (isUnit(c.category)) expect(c.attack + c.health, c.name).toBeGreaterThan(1);
    }
  });
  it('스타터 덱 2개는 코어 규칙에 맞고 에이스가 유닛이다', () => {
    const map = new Map(CORE_SAMPLE_CARDS.map((c) => [c.id, c]));
    for (const d of STARTER_DECKS) {
      const cards = d.cardIds.map((id) => map.get(id)!);
      expect(cards.every(Boolean), d.name).toBe(true);
      const leader = SAMPLE_LEADERS.find((l) => l.id === d.leaderId)!;
      expect(leader).toBeTruthy();
      const rep = validateDeck(cards, leader, null, CORE_RULES);
      expect(rep.errors, d.name).toEqual([]);
      expect(isUnit(map.get(d.aceId!)!.category)).toBe(true);
    }
  });
});
