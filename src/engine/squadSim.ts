// SPDX-License-Identifier: AGPL-3.0-or-later
// 진형 대전 시뮬레이션: 샘플 덱끼리 AI 대전을 돌려 판 길이, 선공 승률, 덱 상성, 공격 유형별 활약을 잽니다.
import { createSquadGame, squadAiTurn, type SquadRules, type Stance } from './squad';
import { SQUAD_DECKS } from '../data/squadSamples';

export interface SquadSimReport {
  games: number;
  avgTurnsEach: number;
  firstWinRate: number;
  drawRate: number;
  unfinished: number;
  suddenDeathRate: number;
  deckWinRate: Record<string, number>;
  matchup: Record<string, number>;
  attackShare: Record<Stance, number>;
  damageShare: Record<Stance, number>;
  spellsPerGame: number;
  noReachPerGame: number;
  longGames: number;
}

export function simulateSquad(rules: SquadRules, gamesPerPair = 40, seedBase = 1, autoParties = false): SquadSimReport {
  let games = 0, turns = 0, firstWins = 0, decided = 0, draws = 0, unfinished = 0, sudden = 0, spells = 0, noReach = 0, long = 0;
  const att: Record<Stance, number> = { melee: 0, ranged: 0, magic: 0 };
  const dmg: Record<Stance, number> = { melee: 0, ranged: 0, magic: 0 };
  const wins: Record<string, number> = {};
  const plays: Record<string, number> = {};
  const mu: Record<string, [number, number]> = {};
  for (let i = 0; i < SQUAD_DECKS.length; i++)
    for (let j = 0; j < SQUAD_DECKS.length; j++) {
      const A = SQUAD_DECKS[i], B = SQUAD_DECKS[j];
      for (let g = 0; g < gamesPerPair; g++) {
        const seed = seedBase + g * 101 + i * 7919 + j * 104729;
        let s = createSquadGame(rules, { name: A.name, deck: A.cards, party: autoParties ? undefined : A.party, isAI: true }, { name: B.name, deck: B.cards, party: autoParties ? undefined : B.party, isAI: true }, seed);
        let guard = 0;
        while (s.winner === null && guard++ < 120) s = squadAiTurn(s);
        games++;
        turns += s.turn;
        if (s.turn > 32) long++;
        if (s.stats.suddenDeath) sudden++;
        spells += s.stats.spellsCast;
        noReach += s.stats.noReach;
        for (const k of ['melee', 'ranged', 'magic'] as Stance[]) {
          att[k] += s.stats.attacks[k];
          dmg[k] += s.stats.damage[k];
        }
        if (s.winner === null) unfinished++;
        else if (s.winner === 'draw') draws++;
        else {
          decided++;
          if (s.winner === s.first) firstWins++;
        }
        if (i !== j) {
          plays[A.name] = (plays[A.name] ?? 0) + 1;
          plays[B.name] = (plays[B.name] ?? 0) + 1;
          if (s.winner === 0) wins[A.name] = (wins[A.name] ?? 0) + 1;
          if (s.winner === 1) wins[B.name] = (wins[B.name] ?? 0) + 1;
          const key = [A.name, B.name].sort().join(' vs ');
          const m = (mu[key] ??= [0, 0]);
          m[1]++;
          if (s.winner === 0 && A.name < B.name) m[0]++;
          if (s.winner === 1 && B.name < A.name) m[0]++;
        }
      }
    }
  const sum = (r: Record<Stance, number>) => Math.max(1, r.melee + r.ranged + r.magic);
  const share = (r: Record<Stance, number>) => ({ melee: r.melee / sum(r), ranged: r.ranged / sum(r), magic: r.magic / sum(r) });
  return {
    games,
    avgTurnsEach: turns / games / 2,
    firstWinRate: firstWins / Math.max(1, decided),
    drawRate: draws / games,
    unfinished,
    suddenDeathRate: sudden / games,
    deckWinRate: Object.fromEntries(Object.keys(plays).map((k) => [k, (wins[k] ?? 0) / plays[k]])),
    matchup: Object.fromEntries(Object.entries(mu).map(([k, [w, n]]) => [k, w / n])),
    attackShare: share(att),
    damageShare: share(dmg),
    spellsPerGame: spells / games,
    noReachPerGame: noReach / games,
    longGames: long,
  };
}
