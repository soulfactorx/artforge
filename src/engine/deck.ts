// 7절 덱빌딩 규칙: 속성 제한, 장수 제한(같은 원본 이미지 포함), 덱 크기, 자동 완성
import { isUnit } from './budget';
import { Rng } from './rng';
import type { Card, Element, LeaderDef, Rules } from './types';

/** dHash 해밍 거리 */
export function hashDistance(a: string, b: string): number {
  if (a.length !== b.length) return 64;
  let d = 0;
  for (let i = 0; i < a.length; i += 4) {
    let x = parseInt(a.slice(i, i + 4), 16) ^ parseInt(b.slice(i, i + 4), 16);
    while (x) {
      d += x & 1;
      x >>= 1;
    }
  }
  return d;
}

/** 같은 카드로 취급하는 키: 같은 id 또는 거의 같은 원본 이미지 */
export function sameCardGroup(cards: Card[]): Map<string, string> {
  const groupOf = new Map<string, string>();
  const reps: Card[] = [];
  for (const c of cards) {
    if (groupOf.has(c.id)) continue;
    let g = c.id;
    if (c.image?.hash) {
      const rep = reps.find((r) => r.image?.hash && hashDistance(r.image.hash, c.image!.hash) <= 6);
      if (rep) g = groupOf.get(rep.id)!;
      else reps.push(c);
    }
    groupOf.set(c.id, g);
  }
  return groupOf;
}

export function allowedElements(leader: LeaderDef, secondary: Element | null): Element[] {
  const out: Element[] = [leader.element, 'neutral'];
  if (secondary && !out.includes(secondary)) out.push(secondary);
  return out;
}

export interface DeckReport {
  ok: boolean;
  errors: string[];
  warnings: string[];
  curve: number[];
  tagCounts: [string, number][];
}

export function validateDeck(cards: Card[], leader: LeaderDef, secondary: Element | null, rules: Rules): DeckReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (cards.length !== rules.deckSize) errors.push(`덱은 ${rules.deckSize}장이어야 합니다 (현재 ${cards.length}장)`);
  if (rules.enforceElements) {
    const allowed = allowedElements(leader, secondary);
    const bad = cards.filter((c) => !allowed.includes(c.element));
    if (bad.length) errors.push(`리더 속성과 맞지 않는 카드 ${bad.length}장: ${[...new Set(bad.map((c) => c.name))].slice(0, 3).join(', ')}`);
  }
  const banned = rules.bannedCategories ?? [];
  const bannedCards = cards.filter((c) => banned.includes(c.category));
  if (bannedCards.length) errors.push(`이 규칙에서 금지된 카테고리 카드 ${bannedCards.length}장: ${[...new Set(bannedCards.map((c) => c.name))].slice(0, 3).join(', ')}`);
  if (rules.maxUnits && cards.filter((c) => isUnit(c.category)).length > rules.maxUnits) {
    errors.push(`이 규칙에서 유닛은 최대 ${rules.maxUnits}장입니다`);
  }
  const groups = sameCardGroup(cards);
  const counts = new Map<string, number>();
  for (const c of cards) counts.set(groups.get(c.id)!, (counts.get(groups.get(c.id)!) ?? 0) + 1);
  for (const c of cards) {
    const n = counts.get(groups.get(c.id)!)!;
    const limit = c.rarity === 'legendary' ? 1 : rules.copies;
    if (n > limit) {
      errors.push(`${c.name}: 최대 ${limit}장 (같은 원본 이미지 포함 ${n}장)`);
      counts.set(groups.get(c.id)!, -1);
    }
  }
  if (rules.core) {
    const legends = cards.filter((c) => c.rarity === 'legendary');
    if (legends.length > 1) errors.push(`레전드 카드는 덱에 1장만 넣을 수 있어요(지금 ${legends.length}장)`);
  }
  const curve = Array(11).fill(0);
  for (const c of cards) curve[Math.min(10, c.cost)] += 1;
  if (rules.core) {
    // 덱 건강: 간단한 조언 세 가지까지
    const units = cards.filter((c) => isUnit(c.category));
    const cheap = units.filter((c) => c.cost <= 2).length;
    const heavy = cards.filter((c) => c.cost >= 6).length;
    const tips: string[] = [];
    if (cards.length && cheap < 4) tips.push(`2코스트 이하 유닛이 ${cheap}장이에요. 4장 이상이면 초반이 편해요`);
    if (cards.length && units.length < 8) tips.push(`유닛이 ${units.length}장이에요. 8장 이상 넣으면 보드를 지키기 쉬워요`);
    if (heavy > 4) tips.push(`6코스트 이상이 ${heavy}장이에요. 4장 이하로 줄이면 손에서 묵히지 않아요`);
    const tags = new Map<string, number>();
    for (const c of cards) for (const t of c.tags) tags.set(t, (tags.get(t) ?? 0) + 1);
    return { ok: errors.length === 0, errors, warnings: tips.slice(0, 3), curve, tagCounts: [...tags.entries()].sort((a, b) => b[1] - a[1]) };
  }
  const unitCount = cards.filter((c) => isUnit(c.category)).length;
  const cheapUnits = cards.filter((c) => isUnit(c.category) && c.cost <= 2).length;
  if (!rules.maxUnits && unitCount < Math.round(rules.deckSize * 0.4)) warnings.push(`유닛이 ${unitCount}장으로 적습니다`);
  const equips = cards.filter((c) => c.category === 'equipment').length;
  const heroes = cards.filter((c) => c.category === 'character').length;
  if (equips > 0 && heroes < Math.max(3, Math.ceil(equips / 2))) warnings.push(`장비 ${equips}장을 장착할 캐릭터가 ${heroes}장뿐입니다(장비는 캐릭터에게만 장착)`);
  if (cheapUnits < Math.round(rules.deckSize * 0.2)) warnings.push(`2코스트 이하 유닛이 ${cheapUnits}장으로 적습니다`);
  const tags = new Map<string, number>();
  for (const c of cards) for (const t of c.tags) tags.set(t, (tags.get(t) ?? 0) + 1);
  const tagCounts = [...tags.entries()].sort((a, b) => b[1] - a[1]);
  return { ok: errors.length === 0, errors, warnings, curve, tagCounts };
}

/** 빈칸을 풀에서 채웁니다(코스트 곡선을 고르게) */
export function autoComplete(current: Card[], pool: Card[], leader: LeaderDef, secondary: Element | null, rules: Rules, seed = 1): Card[] {
  const rng = new Rng(seed);
  const allowed = rules.enforceElements ? allowedElements(leader, secondary) : null;
  const deck = [...current];
  const banned = rules.bannedCategories ?? [];
  const candidates = rng.shuffle(pool.filter((c) => (!allowed || allowed.includes(c.element)) && !banned.includes(c.category)));
  const unitRoom = () => !rules.maxUnits || deck.filter((x) => isUnit(x.category)).length < rules.maxUnits;
  // 원하는 곡선: 저코스트 위주
  const target = (cost: number) => (cost <= 1 ? 4 : cost <= 2 ? 6 : cost <= 3 ? 6 : cost <= 4 ? 5 : cost <= 5 ? 4 : 2) * (rules.deckSize / 30);
  const fits = (c: Card) => {
    if (isUnit(c.category) && !unitRoom()) return false;
    const g = sameCardGroup([...deck, c]);
    const key = g.get(c.id)!;
    const n = [...deck, c].filter((x) => g.get(x.id) === key).length;
    // 코어: 레전드는 덱 전체에 1장
    if (rules.core && c.rarity === 'legendary' && deck.some((x) => x.rarity === 'legendary')) return false;
    return n <= (c.rarity === 'legendary' ? 1 : rules.copies);
  };
  for (let pass = 0; pass < 3 && deck.length < rules.deckSize; pass++) {
    for (const c of candidates) {
      if (deck.length >= rules.deckSize) break;
      const atCost = deck.filter((x) => Math.min(6, x.cost) === Math.min(6, c.cost)).length;
      if (pass === 0 && atCost >= target(c.cost)) continue;
      while (deck.length < rules.deckSize && fits(c)) {
        deck.push(c);
        if (pass === 0) break;
      }
    }
  }
  return deck;
}

/** 덱 코드: 리더|보조속성|카드 id 목록을 base64로 */
export function encodeDeck(leaderId: string, secondary: Element | null, cardIds: string[]): string {
  const raw = JSON.stringify([1, leaderId, secondary, cardIds]);
  return btoa(unescape(encodeURIComponent(raw)));
}

export function decodeDeck(code: string): { leaderId: string; secondary: Element | null; cardIds: string[] } | null {
  try {
    const [v, leaderId, secondary, cardIds] = JSON.parse(decodeURIComponent(escape(atob(code.trim()))));
    if (v !== 1 || typeof leaderId !== 'string' || !Array.isArray(cardIds)) return null;
    return { leaderId, secondary, cardIds: cardIds.filter((x: unknown) => typeof x === 'string') };
  } catch {
    return null;
  }
}

/** 에이스를 정하지 않은 덱: 가장 비싼 유닛(같으면 스탯이 큰 쪽) */
export function autoAce(cards: Card[]): string | undefined {
  const units = cards.filter((c) => isUnit(c.category));
  units.sort((a, b) => b.cost - a.cost || b.attack + b.health - (a.attack + a.health));
  return units[0]?.id;
}

/**
 * 앨범으로 덱 만들기: 사진 카드 최대 10장을 2장씩 넣고(레전드는 1장, 덱 전체 1장),
 * 모자란 칸은 기본 카드로 채웁니다. 에이스는 그중 가장 비싼 유닛.
 */
export function albumDeck(photos: Card[], pool: Card[], leader: LeaderDef, rules: Rules, seed = 1): { cards: Card[]; aceId?: string; used: Card[] } {
  const deck: Card[] = [];
  const used: Card[] = [];
  for (const c of photos) {
    if (used.length >= 10 || deck.length >= rules.deckSize) break;
    if (c.rarity === 'legendary') {
      if (deck.some((x) => x.rarity === 'legendary')) continue;
      deck.push(c);
    } else {
      deck.push(c);
      if (deck.length < rules.deckSize) deck.push(c);
    }
    used.push(c);
  }
  const full = autoComplete(deck, pool, leader, null, rules, seed);
  return { cards: full, aceId: autoAce(used) ?? autoAce(full), used };
}
