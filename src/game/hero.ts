// SPDX-License-Identifier: AGPL-3.0-or-later
// 같은 예산 규칙: 모든 캐릭터는 HP 10, POW 2, SPD 1에서 시작해 9포인트를 나눠 받습니다.
// HP +2 = 1포인트, SPD +1 = 1포인트(덤으로 HP +1), POW +1 = 2포인트.
// 사진은 포인트를 어디에 쓸지(모양)만 정하고, 총합(강함)은 정하지 않습니다.
import { traitFromSeed, type Trait } from './traits';
import type { Alloc, Element, Hero, HeroArt, Role, SkillId } from './types';

export const BUDGET = 9;
export const BASE = { hp: 10, pow: 2, spd: 1 } as const;
export const POW_COST = 2;
export const MAX_POW = 6;
export const MAX_SPD = 5;

/** 포인트 배분 → 실제 스탯 */
export function statsOf(a: Alloc): { hp: number; pow: number; spd: number } {
  return { hp: BASE.hp + 2 * a.hp + a.spd, pow: BASE.pow + a.pow / POW_COST, spd: BASE.spd + a.spd };
}

/** 배분이 규칙에 맞는지 */
export function validAlloc(a: Alloc, budget = BUDGET): boolean {
  const ints = [a.hp, a.pow, a.spd].every((x) => Number.isInteger(x) && x >= 0);
  return ints && a.hp + a.pow + a.spd === budget && a.pow % POW_COST === 0 && a.pow / POW_COST <= MAX_POW - BASE.pow && a.spd <= MAX_SPD - BASE.spd;
}

/**
 * 가중치(체력·힘·속도 성향, 0 이상) → 9포인트 배분. 결정론적.
 * 매번 '목표 비율보다 가장 덜 받은' 스탯에 포인트를 줍니다. POW는 2포인트씩.
 */
export function allocate(weights: { hp: number; pow: number; spd: number }, budget = BUDGET): Alloc {
  const w = { hp: Math.max(0.01, weights.hp), pow: Math.max(0.01, weights.pow), spd: Math.max(0.01, weights.spd) };
  const sum = w.hp + w.pow + w.spd;
  const target = { hp: (w.hp / sum) * budget, pow: (w.pow / sum) * budget, spd: (w.spd / sum) * budget };
  const a: Alloc = { hp: 0, pow: 0, spd: 0 };
  let left = budget;
  while (left > 0) {
    const options: (keyof Alloc)[] = ['hp'];
    if (left >= POW_COST && a.pow / POW_COST < MAX_POW - BASE.pow) options.push('pow');
    if (a.spd < MAX_SPD - BASE.spd) options.push('spd');
    // 목표 대비 부족한 양이 큰 순. 같으면 hp > pow > spd
    let best = options[0];
    let bestGap = -Infinity;
    for (const k of options) {
      const step = k === 'pow' ? POW_COST : 1;
      const gap = target[k] - a[k] - step / 2;
      if (gap > bestGap + 1e-9) {
        bestGap = gap;
        best = k;
      }
    }
    const step = best === 'pow' ? POW_COST : 1;
    a[best] += step;
    left -= step;
  }
  return a;
}

export interface HeroInput {
  id: string;
  name: string;
  art: HeroArt;
  role: Role;
  element: Element;
  skill: SkillId;
  weights?: { hp: number; pow: number; spd: number };
  alloc?: Alloc;
  tags?: string[];
  flavor?: string;
  source?: Hero['source'];
  notes?: string[];
  createdAt?: number;
  /** 고유 특성. 없으면(undefined) id로 정하고, null이면 특성 없음 */
  trait?: Trait | null;
  aiModel?: string;
  preAi?: Hero['preAi'];
}

export function makeHero(h: HeroInput): Hero {
  const trait = h.trait === null ? undefined : (h.trait ?? traitFromSeed(h.id));
  const budget = BUDGET - (trait?.cost ?? 0);
  // 예전 배분(특성 없던 9포인트)이 오면 그 모양을 가중치로 삼아 새 예산에 맞춤
  const old = h.alloc;
  const alloc = old && validAlloc(old, budget) ? old : allocate(h.weights ?? (old ? { hp: old.hp, pow: old.pow, spd: old.spd } : { hp: 1, pow: 1, spd: 1 }), budget);
  return {
    id: h.id,
    name: h.name,
    art: h.art,
    role: h.role,
    element: h.element,
    skill: h.skill,
    alloc,
    ...statsOf(alloc),
    tags: h.tags ?? [],
    flavor: h.flavor ?? '',
    source: h.source ?? 'sample',
    notes: h.notes,
    createdAt: h.createdAt,
    ...(trait ? { trait } : {}),
    ...(h.aiModel ? { aiModel: h.aiModel } : {}),
    ...(h.aiModel && h.preAi ? { preAi: h.preAi } : {}),
  };
}

// ── 표시용 이름

export const ROLE_INFO: Record<Role, { icon: string; name: string; passive: string; entry: string }> = {
  striker: { icon: '⚔️', name: '돌격', passive: '집중 중인 적을 공격하면 피해 +2', entry: '교대로 들어오며 맞은편 적에게 2 피해' },
  guardian: { icon: '🛡️', name: '수호', passive: '막기에 성공하면 반격 피해가 1이 아니라 POW', entry: '교대로 들어오며 이웃 아군 하나를 이번 라운드 막아 줌' },
  tactician: { icon: '🧭', name: '책략', passive: '집중할 때 기세 +3 (보통 +2)', entry: '교대로 들어오며 기세 +2' },
};

export const ELEMENT_INFO: Record<Element, { icon: string; name: string; color: string }> = {
  fire: { icon: '🔥', name: '화염', color: '#e8553d' },
  water: { icon: '🌊', name: '해류', color: '#3d8be8' },
  forest: { icon: '🌿', name: '숲', color: '#3fae5a' },
  light: { icon: '✨', name: '광휘', color: '#e8c33d' },
  shadow: { icon: '🌑', name: '그림자', color: '#8a5ad6' },
  steel: { icon: '⚙️', name: '강철', color: '#8c97a6' },
  neutral: { icon: '⚪', name: '무색', color: '#9a9a9a' },
};

/** 공격 속성 → 피해 +1을 주는 상대 속성 */
export const BEATS: Partial<Record<Element, Element[]>> = { fire: ['forest'], forest: ['water'], water: ['fire'], light: ['shadow'], shadow: ['light'] };
export const hasAdvantage = (att: Element, def: Element) => !!BEATS[att]?.includes(def);
