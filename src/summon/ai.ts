// SPDX-License-Identifier: AGPL-3.0-or-later
// 소환 대전 AI: 가능한 행동을 엔진으로 하나씩 미리 적용해 보고, 판세 점수가 가장 오르는 행동을 고릅니다.
// 쉬움은 점수에 잡음을 섞고 필살기·각인을 쓰지 않습니다.
import { Rng } from '../game/rng';
import { apply, legalActions, other, powerOf, type Action, type Side, type SummonState } from './engine';

export type SummonAiLevel = 'easy' | 'normal';

/** side 입장에서 본 판세 점수 */
export function evaluate(s: SummonState, side: Side): number {
  if (s.winner === side) return 1e6;
  if (s.winner !== null && s.winner !== 'draw') return -1e6;
  const foe = other(side);
  const boardValue = (sd: Side) =>
    s.players[sd].board.reduce((t, u, i) => (u ? t + powerOf(s, sd, i) * 1.1 + u.hp * 0.8 + (u.shield ? u.shield * 0.5 : 0) + (u.card.swift ? 0.3 : 0) : t), 0);
  const me = s.players[side];
  const op = s.players[foe];
  return (
    (me.hp - op.hp) * 1.1 +
    // 소환사 HP가 낮을수록 더 위험하게
    (me.hp <= 8 ? me.hp - 8 : 0) * 0.8 - (op.hp <= 8 ? op.hp - 8 : 0) * 0.8 +
    boardValue(side) - boardValue(foe) +
    (me.hand.length - op.hand.length) * 0.9 +
    (me.momentum - op.momentum) * 0.45
  );
}

/** 이번에 할 행동 하나(턴을 끝내려면 { t: 'end' }) */
export function chooseAction(s: SummonState, level: SummonAiLevel, rng: Rng): Action {
  const side = s.active;
  const base = evaluate(s, side);
  let best: Action = { t: 'end' };
  let bestGain = 0.05;
  for (const a of legalActions(s)) {
    if (a.t === 'end') continue;
    if (level === 'easy' && (a.t === 'skill' || a.t === 'engrave' || a.t === 'move')) continue;
    const after = apply(s, a).state;
    let gain = evaluate(after, side) - base;
    if (level === 'easy') gain += (rng.next() - 0.5) * 3;
    if (gain > bestGain) {
      bestGain = gain;
      best = a;
    }
  }
  return best;
}

/** 멀리건: 소환력 3 넘는 카드는 바꿈 */
export function chooseMulligan(s: SummonState, side: Side): number[] {
  return s.players[side].hand.flatMap((c, i) => (c.cost > 3 ? [i] : []));
}
