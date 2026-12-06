import { describe, expect, it } from 'vitest';
import { SAMPLE_CARDS } from '../src/data/samples';
import { EMPTY_FILTER, filterCards } from '../src/ui/cardFilter';
import { designCard } from '../src/engine/designer';
import { checkBudget } from '../src/engine/budget';

describe('카드 필터', () => {
  it('카테고리·속성은 여러 개 고르면 OR, 서로 다른 조건은 AND', () => {
    const r = filterCards(SAMPLE_CARDS, { ...EMPTY_FILTER, categories: ['spell', 'equipment'], elements: ['fire'] });
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((c) => (c.category === 'spell' || c.category === 'equipment') && c.element === 'fire')).toBe(true);
  });
  it('검색어는 이름·효과 문장·키워드에 닿는다', () => {
    const c = SAMPLE_CARDS.find((x) => x.keywords.includes('guard'))!;
    expect(filterCards(SAMPLE_CARDS, { ...EMPTY_FILTER, q: '수호' })).toContain(c);
    expect(filterCards(SAMPLE_CARDS, { ...EMPTY_FILTER, q: c.name })).toContain(c);
    expect(filterCards(SAMPLE_CARDS, { ...EMPTY_FILTER, q: 'zzzz없는말' })).toHaveLength(0);
  });
  it('코스트 7은 7 이상, 정렬', () => {
    const r = filterCards(SAMPLE_CARDS, { ...EMPTY_FILTER, costs: [7], sort: 'attack' });
    expect(r.every((c) => c.cost >= 7)).toBe(true);
    for (let i = 1; i < r.length; i++) expect(r[i - 1].attack).toBeGreaterThanOrEqual(r[i].attack);
  });
});

describe('카드 고치기', () => {
  it('저장한 공식 입력값으로 다시 계산하면 같은 카드, 바꿔도 예산 안', () => {
    const traits = { seed: 123456789, category: 'beast' as const, element: 'forest' as const, presence: 0.6, aggression: 0.4, uniqueness: 0.5, keywordHints: [], count: 1, tags: ['숲'], name: '이끼곰', flavor: '' };
    const a = designCard(traits, {}, { id: 'x' });
    const b = designCard(traits, {}, { id: 'x' });
    expect({ ...a, createdAt: 0 }).toEqual({ ...b, createdAt: 0 });
    for (const category of ['character', 'beast', 'equipment', 'spell'] as const) {
      for (const d of [-2, 0, 2]) {
        const c = designCard({ ...traits, category }, { cost: Math.max(1, a.cost + d), aggression: 0.9 }, { id: 'x' });
        expect(checkBudget(c).ok).toBe(true);
      }
    }
  });
});
