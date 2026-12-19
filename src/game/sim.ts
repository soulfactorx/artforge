// SPDX-License-Identifier: AGPL-3.0-or-later
// 자동 대전 시뮬레이션(밸런스 확인용). AI끼리 한 판을 끝까지 둡니다.
import { chooseBan, chooseLineup, chooseOrders, type AiLevel } from './ai';
import { createBattle, resolveRound, type BattleState, type Side } from './battle';
import { Rng } from './rng';
import type { Hero } from './types';

export interface SimResult {
  winner: Side | 'draw';
  rounds: number;
  /** 6라운드 째에 HP 합이 뒤지던 쪽이 이겼는지 */
  comeback: boolean;
  /** 판 중간(전체 라운드의 절반)에 뒤지던 쪽이 이겼는지 */
  comebackMid: boolean;
  /** 쓰러진 수로 한 번이라도 뒤졌던 쪽이 이겼는지 */
  comebackKo: boolean;
  final: BattleState;
}

export function playGame(teams: [Hero[], Hero[]], levels: [AiLevel, AiLevel], seed: number): SimResult {
  const rng = new Rng(seed >>> 0);
  // 6명 팀 → 서로 1명 밴 → 4명 선발
  const bans = [chooseBan(teams[1], rng), chooseBan(teams[0], rng)];
  const pool0 = teams[0].filter((_, i) => i !== bans[1]);
  const pool1 = teams[1].filter((_, i) => i !== bans[0]);
  let st = createBattle({ name: 'A', isAI: true, heroes: chooseLineup(pool0, rng) }, { name: 'B', isAI: true, heroes: chooseLineup(pool1, rng) }, rng.int(1e9));
  let behindAt6: Side | null = null;
  const lead: (Side | null)[] = [];
  const koBehind = [false, false];
  while (st.winner === null) {
    const o0 = chooseOrders(st, 0, levels[0], rng.int(1e9));
    const o1 = chooseOrders(st, 1, levels[1], rng.int(1e9));
    st = resolveRound(st, o0, o1).state;
    {
      const hp = st.sides.map((s) => [...s.stage, s.bench].reduce((t, u) => t + (u && u.hp > 0 ? u.hp : 0), 0) - s.ko * 15);
      lead.push(hp[0] < hp[1] ? 0 : hp[1] < hp[0] ? 1 : null);
      // sides[x].ko = x 편에서 쓰러진 캐릭터 수
      if (st.sides[0].ko > st.sides[1].ko) koBehind[0] = true;
      if (st.sides[1].ko > st.sides[0].ko) koBehind[1] = true;
    }
    if (st.round === 7 && st.winner === null) {
      const hp = st.sides.map((s) => [...s.stage, s.bench].reduce((t, u) => t + (u && u.hp > 0 ? u.hp : 0), 0) - s.ko * 15);
      behindAt6 = hp[0] < hp[1] ? 0 : hp[1] < hp[0] ? 1 : null;
    }
  }
  const mid = lead[Math.max(0, Math.floor(lead.length / 2) - 1)] ?? null;
  const w = st.winner;
  return {
    winner: w,
    rounds: st.reports.at(-1)!.round,
    comeback: behindAt6 !== null && w === behindAt6,
    comebackMid: mid !== null && w === mid,
    comebackKo: w !== 'draw' && koBehind[w],
    final: st,
  };
}

export function randomTeam(pool: Hero[], rng: Rng, size = 6): Hero[] {
  return rng.shuffle([...pool]).slice(0, size);
}
