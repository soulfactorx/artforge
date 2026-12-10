// SPDX-License-Identifier: AGPL-3.0-or-later
// 룰 시뮬레이션: 샘플 카드로 AI끼리 여러 판을 돌려 평균 게임 길이, 선공 승률, 운 지수를 잽니다.
import { aiPlayTurn } from './ai';
import { autoComplete } from './deck';
import { createGame } from './game';
import type { Card, LeaderDef, Rules } from './types';

export interface SimTotals {
  games: number;
  turns: number;
  firstWins: number;
  draws: number;
  diceWins: number;
  unfinished: number;
  rolls: number;
  swing: number;
  base: number;
}

export const emptyTotals = (): SimTotals => ({ games: 0, turns: 0, firstWins: 0, draws: 0, diceWins: 0, unfinished: 0, rolls: 0, swing: 0, base: 0 });

/** 한 판 돌려 합계에 더합니다(시드가 같으면 결과도 같음) */
export function simulateOne(rules: Rules, pool: Card[], leaders: LeaderDef[], seed: number, t: SimTotals): SimTotals {
  const la = leaders[seed % leaders.length];
  const lb = leaders[(seed * 7 + 3) % leaders.length];
  const da = autoComplete([], pool, la, lb.element, rules, seed);
  const db = autoComplete([], pool, lb, la.element, rules, seed + 977);
  let s = createGame(rules, { name: 'A', leader: la, deck: da, isAI: true }, { name: 'B', leader: lb, deck: db, isAI: true }, seed);
  const first = s.current;
  let guard = 0;
  while (s.winner === null && guard++ < 160) s = aiPlayTurn(s, 40);
  t.games += 1;
  t.turns += s.turn;
  if (s.winner === null) t.unfinished += 1;
  else if (s.winner === 'draw') t.draws += 1;
  else {
    if (s.winner === first) t.firstWins += 1;
    if (s.players[s.winner].hp > 0 && s.players[1 - s.winner].hp > 0) t.diceWins += 1;
  }
  t.rolls += s.diceStats?.rolls ?? 0;
  t.swing += s.diceStats?.swing ?? 0;
  t.base += s.diceStats?.base ?? 0;
  return t;
}

export interface SimReport {
  games: number;
  /** 한 판 평균 턴 수(양쪽 합산) */
  avgTurns: number;
  firstWinRate: number;
  drawRate: number;
  diceWinRate: number;
  rollsPerGame: number;
  /** 굴림이 바꾼 양 ÷ (기본 피해량 + 굴림이 바꾼 양) */
  luck: number;
}

export function report(t: SimTotals): SimReport {
  const decided = Math.max(1, t.games - t.draws - t.unfinished);
  return {
    games: t.games,
    avgTurns: t.turns / Math.max(1, t.games),
    firstWinRate: t.firstWins / decided,
    drawRate: (t.draws + t.unfinished) / Math.max(1, t.games),
    diceWinRate: t.diceWins / Math.max(1, t.games),
    rollsPerGame: t.rolls / Math.max(1, t.games),
    luck: t.swing / Math.max(1, t.swing + t.base),
  };
}
