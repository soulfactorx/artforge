// SPDX-License-Identifier: AGPL-3.0-or-later
// AI 상대. 내 명령 후보 여러 개와 상대 명령 예측 여러 개를 엔진으로 한 라운드씩 돌려 보고, 평균 점수가 가장 높은 후보를 고릅니다.
// 상대 예측은 상대가 지금까지 낸 명령 습관(habits)을 반영합니다. 그래서 같은 수를 반복하면 AI가 읽어 냅니다.
import { alive, legalOrders, other, powOf, resolveRound, RULES, skillCost, validateOrders, type BattleState, type Order, type OrderKind, type Orders, type Side, type SideState } from './battle';
import { Rng } from './rng';
import type { Hero } from './types';

export type AiLevel = 'easy' | 'normal' | 'hard';

export const AI_LEVELS: Record<AiLevel, { name: string; candidates: number; predictions: number; text: string }> = {
  easy: { name: '쉬움', candidates: 1, predictions: 0, text: '그럴듯한 명령을 무작위로 내요' },
  normal: { name: '보통', candidates: 14, predictions: 5, text: '몇 가지 수를 미리 따져 봐요' },
  hard: { name: '어려움', candidates: 36, predictions: 12, text: '내 습관을 읽고 깊게 따져 봐요' },
};

export const KIND_BASE: Record<OrderKind, number> = { attack: 0.45, guard: 0.22, focus: 0.2, skill: 0.35, swap: 0.06, rest: 1 };

/** 한 칸의 명령 하나를 가중치에 따라 고릅니다 */
function pickOrder(state: BattleState, side: Side, slot: number, rng: Rng, kindW: Record<OrderKind, number>, smart: boolean): Order {
  const me = state.sides[side];
  const foe = state.sides[other(side)];
  const u = me.stage[slot]!;
  const legal = legalOrders(state, side, slot);
  const weights = legal.map((o) => {
    let w = kindW[o.kind];
    if (!smart) return w;
    if (o.kind === 'attack' || (o.kind === 'skill' && o.target !== undefined && foe.stage[o.target])) {
      const t = foe.stage[(o as { target: number }).target]!;
      // 약한 적, 집중 중인 적, 상성 유리한 적을 노림
      w *= 1 + 4 / Math.max(1, t.hp) + (t.charged ? 0.4 : 0);
      if (powOf(u) >= t.hp) w *= 2.2;
    }
    if (o.kind === 'guard') {
      const t = me.stage[o.target]!;
      const danger = foe.stage.reduce((d, e) => d + (alive(e) ? powOf(e) + (e.charged ? 2 : 0) : 0), 0);
      w *= (danger / Math.max(4, t.hp)) * (o.target === slot ? 1 : 0.7);
      if (u.guardStreak >= 1) w *= 0.35;
    }
    if (o.kind === 'focus' && u.charged) w *= 0.4;
    if (o.kind === 'swap') w *= u.hp / u.maxHp < 0.35 ? 6 : 0.3;
    if (o.kind === 'skill' && u.hero.skill === 'firstaid' && o.target !== undefined) {
      const t = me.stage[o.target]!;
      w *= (t.maxHp - t.hp) / 5;
    }
    return Math.max(0.001, w);
  });
  let r = rng.next() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < legal.length; i++) {
    r -= weights[i];
    if (r <= 0) return legal[i];
  }
  return legal[legal.length - 1];
}

/** 규칙에 맞는 명령 묶음 하나(기세가 모자라거나 교대가 겹치면 다른 명령으로 바꿈) */
export function randomOrders(state: BattleState, side: Side, rng: Rng, kindW: Record<OrderKind, number> = KIND_BASE, smart = true): Orders {
  const me = state.sides[side];
  const orders: Orders = me.stage.map(() => null);
  let budget = me.momentum;
  let swapped = false;
  me.stage.forEach((u, i) => {
    if (!alive(u)) return;
    for (let tries = 0; tries < 8; tries++) {
      const o = pickOrder(state, side, i, rng, kindW, smart);
      if (o.kind === 'skill' && skillCost(u) > budget) continue;
      if (o.kind === 'swap' && swapped) continue;
      if (o.kind === 'skill') budget -= skillCost(u);
      if (o.kind === 'swap') swapped = true;
      orders[i] = o;
      return;
    }
    orders[i] = u.bound ? { kind: 'rest' } : { kind: 'focus' };
  });
  return orders;
}

/** 상대 습관 → 명령 종류 가중치 */
function habitWeights(sd: SideState): Record<OrderKind, number> {
  const h = sd.habits;
  const total = h.attack + h.guard + h.focus + h.skill + h.swap;
  if (total < 4) return KIND_BASE;
  const out = { ...KIND_BASE };
  for (const k of ['attack', 'guard', 'focus', 'skill', 'swap'] as OrderKind[]) out[k] = 0.5 * KIND_BASE[k] + (0.5 * h[k]) / total;
  return out;
}

/** side 입장에서 본 판의 점수 */
export function evaluate(state: BattleState, side: Side): number {
  if (state.winner === side) return 10000;
  if (state.winner === other(side)) return -10000;
  if (state.winner === 'draw') return 0;
  const score = (sd: SideState) => {
    let v = sd.momentum * 1.3;
    for (const u of [...sd.stage, sd.bench]) {
      if (!alive(u)) continue;
      v += 12 + u.hp + powOf(u) * 1.5 + (u.charged ? 2.5 : 0) + (u.shield ?? 0) * 0.6 - (u.bound ? 3 : 0);
    }
    return v - sd.ko * 6;
  };
  return score(state.sides[side]) - score(state.sides[other(side)]);
}

export function chooseOrders(state: BattleState, side: Side, level: AiLevel, seed: number, kindW: Record<OrderKind, number> = KIND_BASE): Orders {
  const rng = new Rng(seed >>> 0);
  const cfg = AI_LEVELS[level];
  if (cfg.predictions === 0) return randomOrders(state, side, rng, kindW);
  const foeSide = other(side);
  const foeW = habitWeights(state.sides[foeSide]);
  const predictions: Orders[] = [];
  for (let i = 0; i < cfg.predictions; i++) predictions.push(randomOrders(state, foeSide, rng, level === 'hard' ? foeW : KIND_BASE));
  let best: Orders | null = null;
  let bestScore = -Infinity;
  const seen = new Set<string>();
  for (let i = 0; i < cfg.candidates; i++) {
    const mine = randomOrders(state, side, rng, kindW);
    const key = JSON.stringify(mine);
    if (seen.has(key) || validateOrders(state, side, mine)) continue;
    seen.add(key);
    let total = 0;
    let worst = Infinity;
    for (const p of predictions) {
      const pair: [Orders, Orders] = side === 0 ? [mine, p] : [p, mine];
      const v = evaluate(resolveRound(state, pair[0], pair[1]).state, side);
      total += v;
      worst = Math.min(worst, v);
    }
    // 평균에 최악의 경우를 조금 섞어 너무 도박적인 수를 피함
    const v = total / predictions.length + 0.15 * worst;
    if (v > bestScore) {
      bestScore = v;
      best = mine;
    }
  }
  return best ?? randomOrders(state, side, rng);
}

/** 영웅 하나의 대략적인 위협도(밴·선발용) */
export function threat(h: Hero): number {
  return h.pow * 2.2 + h.spd * 1.2 + h.hp * 0.35;
}

/** AI 밴: 상대 팀 6명 중 가장 위협적인 캐릭터 */
export function chooseBan(enemyTeam: Hero[], rng: Rng): number {
  const scored = enemyTeam.map((h, i) => ({ i, v: threat(h) + rng.next() * 2 }));
  scored.sort((a, b) => b.v - a.v);
  return scored[0].i;
}

/** AI 선발: 남은 캐릭터 중 4명을 [왼, 가운데, 오른, 대기석]으로 */
export function chooseLineup(team: Hero[], rng: Rng): Hero[] {
  const sorted = [...team].sort((a, b) => threat(b) + rng.next() * 3 - (threat(a) + rng.next() * 3)).slice(0, RULES.stageSize + 1);
  // 체력이 가장 높은 캐릭터를 가운데(양옆을 지켜 줄 수 있음), 책략형이 있으면 대기석
  const bench = sorted.find((h) => h.role === 'tactician') ?? sorted[3];
  const rest = sorted.filter((h) => h !== bench);
  rest.sort((a, b) => b.hp - a.hp);
  return [rest[1], rest[0], rest[2], bench];
}
