// 카드 검색·필터·정렬(순수 함수라 테스트할 수 있습니다). 컬렉션과 덱 편집 카드 풀에서 같이 씁니다.
import { cardEffectLines, CATEGORY_LABEL, ELEMENT_LABEL, KEYWORD_LABEL, RARITY_LABEL } from '../engine/labels';
import type { Card, Category, Element, Keyword, Rarity } from '../engine/types';

export type SourceFilter = 'all' | 'mine' | 'sample';
export type SortKey = 'cost' | 'new' | 'name' | 'attack' | 'health' | 'rarity';

export interface CardFilterState {
  q: string;
  elements: Element[];
  categories: Category[];
  /** 7은 '7 이상' */
  costs: number[];
  rarities: Rarity[];
  keywords: Keyword[];
  source: SourceFilter;
  sort: SortKey;
}

export const EMPTY_FILTER: CardFilterState = { q: '', elements: [], categories: [], costs: [], rarities: [], keywords: [], source: 'all', sort: 'cost' };

const RARITY_ORDER: Record<Rarity, number> = { common: 0, rare: 1, epic: 2, legendary: 3 };

/** 검색어가 닿는 글자: 이름, 태그, 플레이버, 카테고리·속성·희귀도·키워드 이름, 효과 문장 */
export function searchText(c: Card): string {
  return [
    c.name,
    c.flavor,
    ...c.tags,
    CATEGORY_LABEL[c.category],
    ELEMENT_LABEL[c.element],
    RARITY_LABEL[c.rarity],
    ...c.keywords.map((k) => KEYWORD_LABEL[k]),
    ...cardEffectLines(c.effects, c.category === 'spell'),
  ]
    .join(' ')
    .toLowerCase();
}

export function activeFilterCount(f: CardFilterState): number {
  return (f.q.trim() ? 1 : 0) + f.elements.length + f.categories.length + f.costs.length + f.rarities.length + f.keywords.length + (f.source !== 'all' ? 1 : 0);
}

export function filterCards(cards: Card[], f: CardFilterState): Card[] {
  // 공백으로 나눈 단어가 모두 들어 있어야 합니다(AND)
  const words = f.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const out = cards.filter((c) => {
    if (f.source === 'mine' && c.source !== 'image') return false;
    if (f.source === 'sample' && c.source !== 'sample') return false;
    if (f.elements.length && !f.elements.includes(c.element)) return false;
    if (f.categories.length && !f.categories.includes(c.category)) return false;
    if (f.costs.length && !f.costs.includes(Math.min(7, c.cost))) return false;
    if (f.rarities.length && !f.rarities.includes(c.rarity)) return false;
    if (f.keywords.length && !f.keywords.every((k) => c.keywords.includes(k))) return false;
    if (words.length) {
      const t = searchText(c);
      if (!words.every((w) => t.includes(w))) return false;
    }
    return true;
  });
  const by: Record<SortKey, (a: Card, b: Card) => number> = {
    cost: (a, b) => a.cost - b.cost || a.name.localeCompare(b.name, 'ko'),
    new: (a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0),
    name: (a, b) => a.name.localeCompare(b.name, 'ko'),
    attack: (a, b) => b.attack - a.attack || a.cost - b.cost,
    health: (a, b) => b.health - a.health || a.cost - b.cost,
    rarity: (a, b) => RARITY_ORDER[b.rarity] - RARITY_ORDER[a.rarity] || a.cost - b.cost,
  };
  return out.sort(by[f.sort]);
}
