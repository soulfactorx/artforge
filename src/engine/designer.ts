// 5절 '카드 설계 엔진' + '밸런서'.
// 이미지 분석(공식 모드 또는 AI 비전)은 CardTraits만 만들고, 숫자는 항상 이 엔진이 정합니다.
import { allocateStats, budgetFor, effectBaseValue, isUnit, KEYWORD_COST } from './budget';
import { Rng } from './rng';
import type { Action, Card, Category, Condition, Effect, Element, Keyword, Rarity, TargetKind, Trigger } from './types';

export interface CardTraits {
  seed: number;
  category: Category;
  element: Element;
  /** 존재감 0..1 → 코스트 */
  presence: number;
  /** 공격 성향 0..1 → 공격/체력 비율 */
  aggression: number;
  /** 독특함 0..1 → 희귀도 */
  uniqueness: number;
  /** 선호 키워드(앞쪽일수록 우선) */
  keywordHints: Keyword[];
  /** 개체 수 → 토큰 소환 */
  count: number;
  tags: string[];
  name: string;
  flavor: string;
  /** 주사위 효과 성향(역동적이거나 주사위·카드·복권이 찍힌 이미지). 피해 효과를 주사위 피해로 */
  dice?: boolean;
}

export interface DesignOptions {
  cost?: number;
  rarity?: Rarity;
  aggression?: number;
  keywords?: Keyword[];
}

// ───────── 설계 2.0 코어 카드 체계: 키워드 4개(+등장·잔향), 행동 6개, 희귀도 3단계, 강철 속성 없음
export type DesignProfile = 'core' | 'lab';
let profile: DesignProfile = 'core';
/** 실험실(확장 기능)을 켜면 예전 카드 체계로 만듭니다 */
export function setDesignProfile(p: DesignProfile) {
  profile = p;
}
export const designProfile = () => profile;
export const CORE_KEYWORDS: Keyword[] = ['guard', 'charge', 'barrier', 'lifesteal'];
export const CORE_ACTIONS: Action[] = ['damage', 'heal', 'draw', 'buff', 'summon', 'destroy'];
const CORE_ELEMENT_KEYWORDS: Record<Element, Keyword[]> = {
  fire: ['charge', 'lifesteal'],
  water: ['barrier', 'guard'],
  forest: ['guard', 'lifesteal'],
  light: ['barrier', 'lifesteal'],
  shadow: ['lifesteal', 'charge'],
  steel: ['guard', 'barrier'],
  neutral: ['guard', 'barrier'],
};
/** 코어에 없는 행동을 가장 가까운 코어 행동으로 */
function coreTemplate(t: Template): Template {
  switch (t.action) {
    case 'freeze':
    case 'bounce':
      return { action: 'damage', target: 'chosenEnemyUnit' };
    case 'debuff':
    case 'rollDamage':
      return { action: 'damage', target: t.target };
    case 'grantBarrier':
      return { action: 'buff', target: t.target === 'allAllyUnits' ? 'allAllyUnits' : t.target };
    case 'armor':
      return { action: 'heal', target: 'myLeader' };
    case 'gainEther':
      return { action: 'draw', target: 'none' };
    default:
      return t;
  }
}
const T = (t: Template): Template => (profile === 'core' ? coreTemplate(t) : t);

export function costFromPresence(presence: number, category: Category): number {
  const raw = 1 + Math.round(Math.min(1, Math.max(0, presence)) * 7);
  if (category === 'equipment') return Math.min(raw, 6);
  return raw;
}

export function rarityFromUniqueness(uniqueness: number, roll: number, category: Category): Rarity {
  const score = uniqueness * 0.7 + roll * 0.3;
  let r: Rarity = score < 0.42 ? 'common' : score < 0.68 ? 'rare' : score < 0.86 ? 'epic' : 'legendary';
  if (category === 'character' && r === 'common') r = 'rare';
  // 코어: 일반·레어·레전드 3단계(에픽은 레어로)
  if (profile === 'core' && r === 'epic') r = 'rare';
  return r;
}

const SLOTS_LAB: Record<Rarity, { keywords: number; effects: number }> = {
  common: { keywords: 1, effects: 0 },
  rare: { keywords: 1, effects: 1 },
  epic: { keywords: 2, effects: 1 },
  legendary: { keywords: 2, effects: 2 },
};
/** 코어: 일반은 효과 0~1개(소환수 무리), 레어 1개, 레전드 2개 */
const SLOTS_CORE: Record<Rarity, { keywords: number; effects: number }> = {
  common: { keywords: 1, effects: 0 },
  rare: { keywords: 1, effects: 1 },
  epic: { keywords: 1, effects: 1 },
  legendary: { keywords: 1, effects: 2 },
};
const SLOTS = new Proxy({} as Record<Rarity, { keywords: number; effects: number }>, { get: (_t, k: string) => (profile === 'core' ? SLOTS_CORE : SLOTS_LAB)[k as Rarity] });

const ELEMENT_KEYWORDS: Record<Element, Keyword[]> = {
  fire: ['charge', 'rush'],
  water: ['ranged', 'barrier'],
  forest: ['growth', 'guard'],
  light: ['barrier', 'lifesteal'],
  shadow: ['stealth', 'lifesteal'],
  steel: ['guard', 'barrier'],
  neutral: ['guard', 'rush'],
};

type Template = { action: Action; target: TargetKind };

/** 카드 주사위 피해에 쓰는 조합(개수, 면 수) */
const DICE_CHOICES: [number, number][] = [[1, 4], [1, 6], [1, 8], [2, 4], [1, 10], [1, 12], [2, 6], [2, 8], [3, 6], [2, 10], [3, 8]];
/** 주사위 성향이면 피해 효과를 주사위 피해로 바꿉니다 */
const diced = (t: Template, traits: CardTraits): Template => T(traits.dice && t.action === 'damage' && profile !== 'core' ? { action: 'rollDamage', target: t.target } : t);

const UNIT_PLAY: Record<Element, Template[]> = {
  fire: [{ action: 'damage', target: 'randomEnemy' }, { action: 'damage', target: 'chosenEnemyUnit' }],
  water: [{ action: 'freeze', target: 'chosenEnemyUnit' }, { action: 'draw', target: 'none' }],
  forest: [{ action: 'summon', target: 'none' }, { action: 'buff', target: 'chosenAllyUnit' }],
  light: [{ action: 'heal', target: 'myLeader' }, { action: 'grantBarrier', target: 'randomAllyUnit' }],
  shadow: [{ action: 'damage', target: 'randomEnemyUnit' }, { action: 'debuff', target: 'chosenEnemyUnit' }],
  steel: [{ action: 'armor', target: 'myLeader' }, { action: 'buff', target: 'self' }],
  neutral: [{ action: 'draw', target: 'none' }, { action: 'armor', target: 'myLeader' }],
};

const UNIT_DEATH: Record<Element, Template[]> = {
  fire: [{ action: 'damage', target: 'randomEnemy' }],
  water: [{ action: 'draw', target: 'none' }],
  forest: [{ action: 'summon', target: 'none' }],
  light: [{ action: 'grantBarrier', target: 'randomAllyUnit' }, { action: 'heal', target: 'myLeader' }],
  shadow: [{ action: 'damage', target: 'randomEnemyUnit' }],
  steel: [{ action: 'armor', target: 'myLeader' }],
  neutral: [{ action: 'heal', target: 'myLeader' }],
};

const SPELL_MAIN: Record<Element, Template[]> = {
  fire: [{ action: 'damage', target: 'chosenEnemy' }, { action: 'damage', target: 'allEnemyUnits' }, { action: 'damage', target: 'enemyLeader' }],
  water: [{ action: 'freeze', target: 'chosenEnemyUnit' }, { action: 'bounce', target: 'chosenEnemyUnit' }, { action: 'draw', target: 'none' }],
  forest: [{ action: 'buff', target: 'chosenAllyUnit' }, { action: 'summon', target: 'none' }],
  light: [{ action: 'heal', target: 'myLeader' }, { action: 'buff', target: 'allAllyUnits' }, { action: 'grantBarrier', target: 'chosenAllyUnit' }],
  shadow: [{ action: 'destroy', target: 'chosenEnemyUnit' }, { action: 'damage', target: 'chosenEnemyUnit' }, { action: 'debuff', target: 'chosenEnemyUnit' }],
  steel: [{ action: 'armor', target: 'myLeader' }, { action: 'buff', target: 'chosenAllyUnit' }],
  neutral: [{ action: 'draw', target: 'none' }],
};

const SUMMON: Template = { action: 'summon', target: 'none' };

const FILLERS: Template[] = [
  { action: 'heal', target: 'myLeader' },
  { action: 'armor', target: 'myLeader' },
];

function eff(trigger: Trigger, condition: Condition, t: Template, amount: number, amount2?: number, amount3?: number): Effect {
  const e: Effect = { trigger, condition, action: t.action, target: t.target, amount };
  if (amount2 !== undefined) e.amount2 = amount2;
  if (amount3 !== undefined) e.amount3 = amount3;
  return e;
}

/** 주어진 가치(value) 안에 들어가는 가장 큰 효과를 만듭니다. 못 만들면 null */
export function fitEffect(
  t: Template,
  value: number,
  trigger: Trigger,
  condition: Condition,
  opts: { count?: number; aggression?: number } = {},
): Effect | null {
  const m = (trigger === 'death' ? 0.8 : 1) * (condition.type === 'allyTag' ? 0.6 : 1);
  const raw = value / m; // 효과 기본 가치로 쓸 수 있는 양
  const probe = (amount: number, a2?: number, a3?: number) => eff(trigger, condition, t, amount, a2, a3);
  switch (t.action) {
    case 'freeze':
    case 'grantBarrier':
    case 'bounce':
    case 'destroy': {
      const e = probe(1);
      return effectBaseValue(e) <= raw + 0.01 ? e : null;
    }
    case 'buff': {
      const per = effectBaseValue(probe(1, 0));
      const pts = Math.floor(raw / per + 1e-9);
      if (pts < 1) return null;
      const atk = Math.round(pts * (opts.aggression ?? 0.5));
      return probe(atk, pts - atk);
    }
    case 'summon': {
      const count = Math.max(1, Math.min(3, opts.count ?? 1));
      for (let c = count; c >= 1; c--) {
        const per = raw / c - 0.5; // 토큰 한 개 스탯 합
        const stats = Math.floor(per + 1e-9);
        if (stats >= 2) {
          const atk = Math.max(1, Math.round(stats * (opts.aggression ?? 0.5)));
          const hp = Math.max(1, stats - atk);
          if (atk + hp <= stats) return probe(c, atk, hp);
        }
      }
      return null;
    }
    case 'rollDamage': {
      // 기대값이 가장 큰 주사위 조합 중 예산에 들어가는 것
      let best: Effect | null = null;
      for (const [n, sides] of DICE_CHOICES) {
        const e = probe(n, sides);
        if (effectBaseValue(e) <= raw + 0.01 && (!best || effectBaseValue(e) > effectBaseValue(best))) best = e;
      }
      return best;
    }
    default: {
      const per = effectBaseValue(probe(1));
      const amount = Math.floor(raw / per + 1e-9);
      return amount >= 1 ? probe(amount) : null;
    }
  }
}

function pickKeywords(rng: Rng, traits: CardTraits, n: number, budget: number): Keyword[] {
  const pool: Keyword[] = [];
  const core = profile === 'core';
  for (const k of [...traits.keywordHints, ...(core ? CORE_ELEMENT_KEYWORDS : ELEMENT_KEYWORDS)[traits.element]]) if (!pool.includes(k) && (!core || CORE_KEYWORDS.includes(k))) pool.push(k);
  const picked: Keyword[] = [];
  let spent = 0;
  for (const k of pool) {
    if (picked.length >= n) break;
    if (traits.category === 'equipment' && (k === 'charge' || k === 'rush' || k === 'growth')) continue;
    // 키워드는 예산의 45%까지만
    if (spent + KEYWORD_COST[k] > budget * 0.45) continue;
    // 상성 정리: 원거리와 수호는 같이 두지 않음
    if ((k === 'guard' && picked.includes('ranged')) || (k === 'ranged' && picked.includes('guard'))) continue;
    if ((k === 'charge' && picked.includes('rush')) || (k === 'rush' && picked.includes('charge'))) continue;
    picked.push(k);
    spent += KEYWORD_COST[k];
  }
  void rng;
  return picked;
}

/** 키워드 후보 3개(미리보기에서 교체용) */
export function keywordCandidates(traits: CardTraits): Keyword[] {
  const pool: Keyword[] = [];
  const core = profile === 'core';
  for (const k of [...traits.keywordHints, ...(core ? CORE_ELEMENT_KEYWORDS : ELEMENT_KEYWORDS)[traits.element], 'guard', 'barrier', core ? 'charge' : 'rush'] as Keyword[]) {
    if (!pool.includes(k) && (!core || CORE_KEYWORDS.includes(k))) pool.push(k);
  }
  return pool.slice(0, 3);
}

function buildSpellEffects(rng: Rng, traits: CardTraits, cost: number, rarity: Rarity): Effect[] {
  const budget = budgetFor(cost);
  const pool = SPELL_MAIN[traits.element].map(T).filter((t) => {
    if (t.action === 'destroy') return cost >= 4;
    if (t.target === 'allEnemyUnits') return cost >= 3;
    return true;
  });
  const main = diced(pool[traits.seed % pool.length], traits);
  const effects: Effect[] = [];
  const share = rarity === 'common' ? 1 : 0.75;
  const first = fitEffect(main, budget * share, 'play', { type: 'none' }, { count: traits.count, aggression: traits.aggression });
  if (first) effects.push(first);
  let left = budget - effects.reduce((s, e) => s + effectBaseValue(e), 0);
  if (left >= 1) {
    const fillerPool: Template[] = (rarity === 'common' ? FILLERS : [{ action: 'draw', target: 'none' } as Template, ...UNIT_PLAY[traits.element], ...FILLERS]).map(T);
    for (const f of fillerPool) {
      if (effects.some((e) => e.action === f.action && e.target === f.target)) continue;
      const e = fitEffect(f, left, 'play', { type: 'none' }, { count: 1, aggression: traits.aggression });
      if (e) {
        effects.push(e);
        left -= effectBaseValue(e);
        if (left < 1) break;
      }
    }
  }
  // 대상 선택이 필요한 효과는 하나만(선택한 대상을 공유하지 않기 위해)
  const chosen = effects.filter(needsChoice);
  if (chosen.length > 1) return effects.filter((e) => !needsChoice(e) || e === chosen[0]);
  void rng;
  return effects;
}

export function needsChoice(e: Effect): boolean {
  return e.target === 'chosenEnemy' || e.target === 'chosenEnemyUnit' || e.target === 'chosenAllyUnit';
}

function buildUnitEffects(rng: Rng, traits: CardTraits, cost: number, rarity: Rarity, keywordSpend: number): Effect[] {
  const beast = traits.category === 'beast';
  // 소환수는 무리: 여러 마리가 찍힌 사진이면 일반 등급이어도 토큰 소환 효과 1개
  const slots = SLOTS[rarity].effects || (beast && traits.count >= 2 ? 1 : 0);
  if (slots === 0) return [];
  const budget = budgetFor(cost, traits.category);
  // 효과에 쓸 수 있는 예산: 스탯이 최소 체력 1 + 약간 남도록
  let room = Math.max(0, budget - keywordSpend - Math.max(2, Math.ceil(budget * 0.4)));
  // 소환수의 첫 효과는 절반 확률(여러 마리가 찍혔으면 항상)로 토큰 소환. 본체는 스탯 2만 남겨도 됨
  const swarmFirst = beast && (traits.count >= 2 || ((traits.seed >>> 7) & 1) === 0);
  if (swarmFirst) room = Math.max(room, budget - keywordSpend - 2);
  const effects: Effect[] = [];
  const tag = traits.tags[0];
  for (let i = 0; i < slots && room >= 1; i++) {
    const isDeath = i === 1 || (traits.element === 'shadow' && rarity !== 'legendary');
    const pool = (isDeath ? UNIT_DEATH : UNIT_PLAY)[traits.element].map(T);
    const normal = diced(pool[(traits.seed >>> (i * 3)) % pool.length], traits);
    const t = swarmFirst && i === 0 ? SUMMON : normal;
    const useTag = rarity !== 'rare' && !!tag && i === 0 && rng.next() < 0.5;
    const cond: Condition = useTag ? { type: 'allyTag', tag } : { type: 'none' };
    const alloc = slots === 2 && i === 0 ? room * 0.6 : room;
    let e = fitEffect(t, alloc, isDeath ? 'death' : 'play', cond, { count: traits.count, aggression: traits.aggression });
    // 토큰이 안 들어가면 원래 속성 효과로
    if (!e && t !== normal) e = fitEffect(normal, alloc, isDeath ? 'death' : 'play', cond, { count: traits.count, aggression: traits.aggression });
    if (!e) continue;
    // 잔향에는 선택 대상 금지
    if (isDeath && needsChoice(e)) continue;
    const v = effectBaseValue(e) * (isDeath ? 0.8 : 1) * (useTag ? 0.6 : 1);
    room -= v;
    effects.push(e);
  }
  return effects;
}

let idCounter = 0;
export function newId(prefix: string) {
  idCounter = (idCounter + 1) % 1e6;
  return `${prefix}_${Date.now().toString(36)}${idCounter.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

/** 특성 → 카드. 같은 특성과 옵션이면 항상 같은 카드가 나옵니다. */
export function designCard(traits0: CardTraits, opts: DesignOptions = {}, base?: Partial<Card>): Card {
  // 코어: 강철 속성은 무색으로, 주사위 효과 없음, 태그 2개
  const traits: CardTraits =
    profile === 'core'
      ? { ...traits0, element: traits0.element === 'steel' ? 'neutral' : traits0.element, dice: false, keywordHints: traits0.keywordHints.filter((k) => CORE_KEYWORDS.includes(k)), tags: traits0.tags.slice(0, 2) }
      : traits0;
  const rng = new Rng(traits.seed);
  const roll = rng.next();
  const category = traits.category;
  const baseCost = costFromPresence(traits.presence, category);
  const cost = Math.max(category === 'spell' ? 1 : 0, Math.min(10, opts.cost ?? baseCost));
  const rarity = opts.rarity ?? rarityFromUniqueness(traits.uniqueness, roll, category);
  const aggression = opts.aggression ?? traits.aggression;
  const budget = budgetFor(cost, category);

  let keywords: Keyword[] = [];
  let effects: Effect[] = [];
  let attack = 0;
  let health = 0;

  if (category === 'spell') {
    effects = buildSpellEffects(rng, traits, cost, rarity);
  } else {
    keywords = opts.keywords ?? pickKeywords(rng, traits, SLOTS[rarity].keywords, budget);
    if (category === 'equipment') keywords = keywords.filter((k) => k !== 'charge' && k !== 'rush' && k !== 'growth');
    if (profile === 'core') keywords = keywords.filter((k) => CORE_KEYWORDS.includes(k));
    const kSpend = keywords.reduce((s, k) => s + KEYWORD_COST[k], 0);
    effects = isUnit(category) ? buildUnitEffects(rng, traits, cost, rarity, kSpend) : [];
    const stats = allocateStats(category, cost, keywords, effects, aggression);
    attack = stats.attack;
    health = stats.health;
    keywords = stats.keywords;
    effects = stats.effects;
  }

  return {
    id: base?.id ?? newId('card'),
    name: traits.name,
    category,
    element: traits.element,
    cost,
    attack,
    health,
    rarity,
    keywords,
    effects,
    tags: traits.tags.slice(0, profile === 'core' ? 2 : 3),
    flavor: traits.flavor,
    source: base?.source ?? 'image',
    image: base?.image,
    emoji: base?.emoji,
    origin: base?.origin
      ? { ...base.origin, aggression, baseCost, keywordCandidates: keywordCandidates(traits) }
      : undefined,
    createdAt: base?.createdAt ?? Date.now(),
  };
}
