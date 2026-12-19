// SPDX-License-Identifier: AGPL-3.0-or-later
// 소환 대전 자동 대전(밸런스 확인용)
import { Rng } from '../game/rng';
import { chooseAction, chooseMulligan, type SummonAiLevel } from './ai';
import type { SummonCard } from './card';
import { apply, createGame, roundOf, type Side, type SummonState } from './engine';

export interface SummonSimResult {
  winner: Side | 'draw';
  rounds: number;
  first: Side;
  final: SummonState;
}

export function playSummonGame(decks: [SummonCard[], SummonCard[]], levels: [SummonAiLevel, SummonAiLevel], seed: number): SummonSimResult {
  const rng = new Rng(seed >>> 0);
  let s = createGame({ name: 'A', isAI: true, deck: decks[0] }, { name: 'B', isAI: true, deck: decks[1] }, rng.int(1e9));
  for (const side of [0, 1] as Side[]) s = apply(s, { t: 'mulligan', side, replace: chooseMulligan(s, side) }).state;
  let steps = 0;
  while (s.winner === null) {
    if (++steps > 5000) throw new Error('끝나지 않는 판');
    s = apply(s, chooseAction(s, levels[s.active], rng)).state;
  }
  return { winner: s.winner, rounds: roundOf(s), first: s.first, final: s };
}
