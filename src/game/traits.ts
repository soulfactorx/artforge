// SPDX-License-Identifier: AGPL-3.0-or-later
// 고유 특성: "조건 + 효과" 조합. 사진마다 하나씩 생기고, 같은 9포인트 예산에서 값을 치릅니다.
// 특성이 셀수록 스탯 포인트가 줄어서, 어떤 조합이든 총합 강함은 비슷하게 유지됩니다.
import { seedFrom } from './rng';

export type TraitTrigger = 'start' | 'entry' | 'guarded' | 'focus' | 'hit' | 'hurt' | 'kill' | 'allyDown' | 'awaken' | 'climax';
export type TraitEffect = 'momentum' | 'heal' | 'jab' | 'power' | 'shield' | 'mend' | 'charge';

export interface Trait {
  trigger: TraitTrigger;
  effect: TraitEffect;
  amount: number;
  /** 스탯 예산에서 빼는 포인트(0~2) */
  cost: number;
}

/** 조건: 이름과 한 판에 대략 몇 번 일어나는지(가격 계산용) */
export const TRIGGERS: Record<TraitTrigger, { text: string; short: string; per: number; icon: string }> = {
  start: { text: '처음 무대에 설 때', short: '첫 등장', per: 1, icon: '🎬' },
  entry: { text: '교대나 빈자리로 들어올 때', short: '들어올 때', per: 0.8, icon: '🚪' },
  guarded: { text: '막기로 공격을 막아 내면', short: '막아 내면', per: 1, icon: '🛡' },
  focus: { text: '집중할 때마다', short: '집중 시', per: 1.2, icon: '✦' },
  hit: { text: '공격으로 피해를 줄 때마다', short: '명중 시', per: 3, icon: '⚔' },
  hurt: { text: '공격을 맞을 때마다', short: '피격 시', per: 3, icon: '💢' },
  kill: { text: '적을 쓰러뜨리면', short: '처치 시', per: 0.6, icon: '💀' },
  allyDown: { text: '아군이 쓰러지면', short: '아군 쓰러지면', per: 1, icon: '🕯' },
  awaken: { text: '각성할 때', short: '각성 시', per: 0.6, icon: '🔆' },
  climax: { text: '클라이맥스가 시작되면', short: '클라이맥스', per: 0.6, icon: '🔥' },
};

/** 효과: 1만큼의 대략적인 가치(포인트) */
export const EFFECTS: Record<TraitEffect, { value: number; text: (n: number) => string }> = {
  momentum: { value: 0.6, text: (n) => `기세 +${n}` },
  heal: { value: 0.5, text: (n) => `자신 HP +${n}` },
  jab: { value: 0.7, text: (n) => `맞은편 적에게 ${n} 피해` },
  power: { value: 3.2, text: (n) => `이번 대전 동안 힘 +${n}` },
  shield: { value: 0.5, text: (n) => `보호막 ${n} (다음 피해 -${n})` },
  mend: { value: 0.45, text: (n) => `이웃 HP +${n}` },
  charge: { value: 1.4, text: () => `다음 공격 +3` },
};

/** 조건마다 어울리는 효과(쌓이면 지나치게 세지는 조합은 뺌) */
const ALLOWED: Record<TraitTrigger, TraitEffect[]> = {
  start: ['momentum', 'jab', 'power', 'shield', 'charge'],
  entry: ['momentum', 'jab', 'shield', 'mend', 'charge', 'heal'],
  guarded: ['momentum', 'heal', 'jab', 'charge', 'mend'],
  focus: ['heal', 'shield', 'jab', 'mend'],
  hit: ['momentum', 'heal'],
  hurt: ['momentum', 'jab', 'shield'],
  kill: ['momentum', 'heal', 'power', 'charge'],
  allyDown: ['momentum', 'power', 'heal', 'shield', 'charge'],
  awaken: ['momentum', 'heal', 'power', 'shield', 'charge', 'mend'],
  climax: ['momentum', 'power', 'heal', 'jab', 'charge'],
};

export const MAX_TRAIT_COST = 2;
const MAX_AMOUNT: Record<TraitEffect, number> = { momentum: 3, heal: 6, jab: 4, power: 1, shield: 4, mend: 4, charge: 1 };

/** 조건·효과·양 → 포인트 가격. 범위 밖이면 null */
/** 시뮬레이션으로 맞춘 전체 가격 배율(스탯 포인트가 생각보다 값져서 특성을 싸게) */
export let PRICE_SCALE = 0.6;
export const setPriceScale = (x: number) => (PRICE_SCALE = x);

export function priceOf(trigger: TraitTrigger, effect: TraitEffect, amount: number): number | null {
  const raw = TRIGGERS[trigger].per * EFFECTS[effect].value * amount * PRICE_SCALE;
  // 모든 캐릭터가 특성을 하나씩 가지므로, 기본 세기(가치 1 정도)는 공짜이고 그보다 센 만큼만 포인트를 내요
  const cost = Math.max(0, Math.round(raw) - 1);
  if (cost > MAX_TRAIT_COST || raw < 0.3) return null;
  return cost;
}

/** 이 조건·효과로 만들 수 있는 (양, 가격) 목록 */
export function options(trigger: TraitTrigger, effect: TraitEffect): { amount: number; cost: number }[] {
  const out: { amount: number; cost: number }[] = [];
  for (let n = 1; n <= MAX_AMOUNT[effect]; n++) {
    const cost = priceOf(trigger, effect, n);
    if (cost !== null) out.push({ amount: n, cost });
  }
  return out;
}

export function makeTrait(trigger: TraitTrigger, effect: TraitEffect, pick: number): Trait {
  const opts = options(trigger, effect);
  if (!opts.length) throw new Error(`특성 조합 불가: ${trigger}/${effect}`);
  const o = opts[Math.min(opts.length - 1, Math.max(0, Math.floor(pick * opts.length)))];
  return { trigger, effect, amount: o.amount, cost: o.cost };
}

export function traitText(t: Trait): string {
  return `${TRIGGERS[t.trigger].text} ${EFFECTS[t.effect].text(t.amount)}`;
}
export const traitIcon = (t: Trait) => TRIGGERS[t.trigger].icon;

/** 조건·효과 후보 중 가중치로 하나 고르기(결정론적) */
export function weightedPick<K extends string>(scores: Record<K, number>, r: number): K {
  const keys = Object.keys(scores) as K[];
  const total = keys.reduce((t, k) => t + Math.max(0.01, scores[k]), 0);
  let x = r * total;
  for (const k of keys) {
    x -= Math.max(0.01, scores[k]);
    if (x <= 0) return k;
  }
  return keys[keys.length - 1];
}

/** 특징 점수 없이 id만으로 정하는 특성(샘플·예전 캐릭터용) */
export function traitFromSeed(seed: string, triggerScores?: Partial<Record<TraitTrigger, number>>, effectScores?: Partial<Record<TraitEffect, number>>): Trait {
  const u = (s: string) => (seedFrom(seed + ':' + s) % 10007) / 10007;
  const ts = Object.fromEntries((Object.keys(TRIGGERS) as TraitTrigger[]).map((k) => [k, 1 + (triggerScores?.[k] ?? 0)])) as Record<TraitTrigger, number>;
  const trigger = weightedPick(ts, u('trigger'));
  const es = Object.fromEntries(ALLOWED[trigger].map((k) => [k, 1 + (effectScores?.[k] ?? 0)])) as Record<TraitEffect, number>;
  const effect = weightedPick(es, u('effect'));
  return makeTrait(trigger, effect, u('amount'));
}

export const allowedEffects = (t: TraitTrigger) => ALLOWED[t];

/** 카드용 짧은 설명 */
export const traitShort = (t: Trait) => `${TRIGGERS[t.trigger].short}: ${EFFECTS[t.effect].text(t.amount)}`;
