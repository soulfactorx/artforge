// SPDX-License-Identifier: AGPL-3.0-or-later
// 소환 대전: 캐릭터 → 카드 변환과 덱 규칙.
// 같은 코스트 카드는 어떤 사진이든 예산(2 × 코스트 + 2)이 같고, 사진은 예산을 나누는 모양만 정합니다.
import { EFFECTS, TRIGGERS, type Trait, type TraitEffect } from '../game/traits';
import type { Element, Hero, Role, SkillId } from '../game/types';

export const DECK_SIZE = 24;
export const MAX_COPIES = 2;
export const MIN_COST = 1;
export const MAX_COST = 7;
/** 신속(소환한 턴에도 공격)의 가격 */
export const SWIFT_PRICE = 2;
/** 힘 몫의 범위: 체력형 → 힘형 */
export const ATK_SHARE = { min: 0.2, max: 0.4 } as const;
/** SPD 포인트 비율이 이 이상이면 속도형(신속) */
export const SWIFT_RATIO = 0.34;

export const budgetOf = (cost: number) => 2 * cost + 2;

/** 소환 대전용 특성: 지휘전 특성의 양을 작은 스탯 단위에 맞게 줄인 것 */
export interface SummonTrait extends Trait {}

export interface SummonCard {
  /** 덱 안에서 카드 한 장을 가리키는 id */
  id: string;
  heroId: string;
  name: string;
  cost: number;
  atk: number;
  hp: number;
  swift: boolean;
  role: Role;
  element: Element;
  skill: SkillId;
  trait?: SummonTrait;
  tags: string[];
}

/** 덱에 저장하는 한 줄: 어떤 캐릭터를 몇 코스트로 넣었는지 */
export interface DeckEntry {
  heroId: string;
  cost: number;
}

const HALVED: TraitEffect[] = ['heal', 'jab', 'shield', 'mend', 'momentum'];

export function scaleTrait(t: Trait): SummonTrait {
  const amount = HALVED.includes(t.effect) ? Math.max(1, Math.ceil(t.amount / 2)) : t.amount;
  return { ...t, amount };
}

/** 사진의 스탯 모양(지휘전 포인트 배분)에서 힘 몫을 구함 */
export function atkShareOf(hero: Pick<Hero, 'alloc'>): number {
  const { hp, pow } = hero.alloc;
  const t = hp + pow > 0 ? pow / (hp + pow) : 0.5;
  return Math.min(ATK_SHARE.max, Math.max(ATK_SHARE.min, ATK_SHARE.min + (ATK_SHARE.max - ATK_SHARE.min) * t * 1.25));
}

export function isSpeedShape(hero: Pick<Hero, 'alloc'>): boolean {
  const { hp, pow, spd } = hero.alloc;
  const total = hp + pow + spd;
  return total > 0 && spd / total >= SWIFT_RATIO;
}

/** 캐릭터를 cost 코스트 카드로. 같은 캐릭터·같은 코스트면 언제나 같은 카드 */
export function heroToCard(hero: Hero, cost: number, id = `${hero.id}@${cost}`): SummonCard {
  if (!Number.isInteger(cost) || cost < MIN_COST || cost > MAX_COST) throw new Error(`코스트는 ${MIN_COST}~${MAX_COST}: ${cost}`);
  const trait = hero.trait ? scaleTrait(hero.trait) : undefined;
  let points = budgetOf(cost) - (trait?.cost ?? 0);
  const swift = isSpeedShape(hero) && points - SWIFT_PRICE >= 2;
  if (swift) points -= SWIFT_PRICE;
  let atk = Math.round(points * atkShareOf(hero));
  atk = Math.max(points >= 2 ? 1 : 0, Math.min(points - 1, atk));
  const hp = Math.max(1, points - atk);
  return { id, heroId: hero.id, name: hero.name, cost, atk, hp, swift, role: hero.role, element: hero.element, skill: hero.skill, trait, tags: hero.tags };
}

/** 사진이 추천하는 기본 등급(1~7). 체력 몫이 클수록, 특성이 비쌀수록 높게 */
export function suggestedCost(hero: Hero): number {
  const seed = [...hero.id].reduce((t, c) => (t * 31 + c.charCodeAt(0)) >>> 0, 7);
  const base = 2 + (seed % 4); // 2~5
  const tilt = hero.alloc.hp >= 5 ? 1 : hero.alloc.spd >= 4 ? -1 : 0;
  return Math.min(MAX_COST, Math.max(MIN_COST, base + tilt + ((hero.trait?.cost ?? 0) > 1 ? 1 : 0)));
}

export type DeckProblem = { code: 'size'; count: number } | { code: 'copies'; heroId: string; count: number } | { code: 'cost'; heroId: string; cost: number } | { code: 'missing'; heroId: string };

/** 덱 규칙 검사. 문제가 없으면 빈 배열 */
export function validateDeck(entries: DeckEntry[], known?: (heroId: string) => boolean): DeckProblem[] {
  const out: DeckProblem[] = [];
  if (entries.length !== DECK_SIZE) out.push({ code: 'size', count: entries.length });
  const counts = new Map<string, number>();
  for (const e of entries) {
    counts.set(e.heroId, (counts.get(e.heroId) ?? 0) + 1);
    if (!Number.isInteger(e.cost) || e.cost < MIN_COST || e.cost > MAX_COST) out.push({ code: 'cost', heroId: e.heroId, cost: e.cost });
    if (known && !known(e.heroId)) out.push({ code: 'missing', heroId: e.heroId });
  }
  for (const [heroId, count] of counts) if (count > MAX_COPIES) out.push({ code: 'copies', heroId, count });
  return out;
}

export function buildDeck(entries: DeckEntry[], heroes: Map<string, Hero> | Hero[]): SummonCard[] {
  const map = Array.isArray(heroes) ? new Map(heroes.map((h) => [h.id, h])) : heroes;
  return entries.map((e, i) => {
    const h = map.get(e.heroId);
    if (!h) throw new Error(`없는 캐릭터: ${e.heroId}`);
    return heroToCard(h, e.cost, `${e.heroId}@${e.cost}#${i}`);
  });
}

/** 자동 덱이 맞추는 코스트 곡선(합계 24) */
export const AUTO_CURVE: Record<number, number> = { 1: 3, 2: 5, 3: 5, 4: 4, 5: 3, 6: 2, 7: 2 };

/**
 * 가진 캐릭터로 코스트 곡선에 맞춘 24장 덱. 캐릭터마다 2장까지.
 * 캐릭터의 추천 등급에 가까운 칸부터 채우고, 모자라면 순서대로 돌려 씁니다. 결정론적.
 */
export function autoDeck(heroes: Hero[]): DeckEntry[] {
  if (heroes.length * MAX_COPIES < DECK_SIZE) throw new Error(`캐릭터가 ${Math.ceil(DECK_SIZE / MAX_COPIES)}명 이상 필요해요`);
  const slots: number[] = [];
  for (const [c, n] of Object.entries(AUTO_CURVE)) for (let i = 0; i < n; i++) slots.push(Number(c));
  const used = new Map<string, number>();
  const out: DeckEntry[] = [];
  const pref = heroes.map((h) => ({ h, s: suggestedCost(h) }));
  for (const cost of slots) {
    const cands = pref.filter((p) => (used.get(p.h.id) ?? 0) < MAX_COPIES).sort((a, b) => Math.abs(a.s - cost) - Math.abs(b.s - cost) || (used.get(a.h.id) ?? 0) - (used.get(b.h.id) ?? 0));
    const pick = cands[0].h;
    used.set(pick.id, (used.get(pick.id) ?? 0) + 1);
    out.push({ heroId: pick.id, cost });
  }
  return out;
}

const SUMMON_TRIGGER_TEXT: Partial<Record<Trait['trigger'], string>> = {
  start: '소환될 때',
  entry: '소환되거나 자리를 옮길 때',
  guarded: '엄호로 공격을 대신 받으면',
  focus: '내가 각인할 때마다',
};
const SUMMON_EFFECT_TEXT: Partial<Record<TraitEffect, (n: number) => string>> = {
  heal: (n) => `자신 체력 +${n}`,
  mend: (n) => `이웃 아군 체력 +${n}`,
  charge: () => '다음 공격 +2',
};

/** 소환 대전 규칙에 맞춘 특성 설명 */
export function summonTraitText(t: Trait): string {
  const trig = SUMMON_TRIGGER_TEXT[t.trigger] ?? TRIGGERS[t.trigger].text;
  const eff = SUMMON_EFFECT_TEXT[t.effect]?.(t.amount) ?? EFFECTS[t.effect].text(t.amount);
  return `${trig} ${eff}`;
}
