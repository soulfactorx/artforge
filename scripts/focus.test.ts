// 집중(기세 모으기) 가치 리포트: npx vitest run scripts/focus.test.ts (CI에서는 돌리지 않음)
import { it } from 'vitest';
import { chooseBan, chooseLineup, chooseOrders, KIND_BASE } from '../src/game/ai';
import { createBattle, resolveRound, RULES, type Orders, type Side } from '../src/game/battle';
import { Rng } from '../src/game/rng';
import { SAMPLE_HEROES } from '../src/game/samples';
import { randomTeam } from '../src/game/sim';

const N = Number(process.env.N ?? 120);
const VARIANTS: Record<string, Partial<typeof RULES>> = JSON.parse(process.env.VARIANTS ?? '{"now":{}}');
const NO_FOCUS = { ...KIND_BASE, focus: 0 };

function game(seed: number, noFocusSide: Side | null) {
  const rng = new Rng(seed);
  const teams = [randomTeam(SAMPLE_HEROES, rng), randomTeam(SAMPLE_HEROES, rng)];
  const bans = [chooseBan(teams[1], rng), chooseBan(teams[0], rng)];
  const p0 = teams[0].filter((_, i) => i !== bans[1]), p1 = teams[1].filter((_, i) => i !== bans[0]);
  let st = createBattle({ name: 'A', isAI: true, heroes: chooseLineup(p0, rng) }, { name: 'B', isAI: true, heroes: chooseLineup(p1, rng) }, rng.int(1e9));
  const count = { attack: 0, guard: 0, focus: 0, skill: 0, swap: 0, rest: 0 };
  while (st.winner === null) {
    const o: Orders[] = ([0, 1] as Side[]).map((s) => chooseOrders(st, s, 'normal', rng.int(1e9), s === noFocusSide ? NO_FOCUS : KIND_BASE));
    for (const x of o) for (const y of x) if (y) count[y.kind]++;
    st = resolveRound(st, o[0], o[1]).state;
  }
  return { winner: st.winner, rounds: st.round, count };
}

it('focus report', { timeout: 3_600_000 }, () => {
  const base = { ...RULES };
  for (const [name, v] of Object.entries(VARIANTS)) {
    Object.assign(RULES, base, v);
    const total = { attack: 0, guard: 0, focus: 0, skill: 0, swap: 0, rest: 0 };
    let rounds = 0;
    for (let i = 0; i < N; i++) {
      const g = game(1000 + i, null);
      rounds += g.rounds;
      for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += g.count[k];
    }
    const all = Object.values(total).reduce((a, b) => a + b, 0);
    // 집중을 쓰는 쪽 vs 안 쓰는 쪽 (자리 바꿔 가며)
    let w = 0, n = 0;
    for (let i = 0; i < N; i++) {
      const nf: Side = i % 2 === 0 ? 1 : 0;
      const g = game(5000 + i, nf);
      if (g.winner === 'draw') continue;
      n++;
      if (g.winner !== nf) w++;
    }
    const share = (k: keyof typeof total) => `${k} ${((100 * total[k]) / all).toFixed(0)}%`;
    console.log(`[${name}] 집중 쓰는 쪽 승률 ${((100 * w) / n).toFixed(0)}% | 평균 ${(rounds / N).toFixed(1)}R | ${(['attack', 'guard', 'focus', 'skill', 'swap'] as const).map(share).join(' ')}`);
  }
  Object.assign(RULES, base);
});
