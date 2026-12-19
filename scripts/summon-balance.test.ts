// 소환 대전 밸런스 리포트: N=300 npx vitest run scripts/summon-balance.test.ts --silent=false (CI에서는 돌리지 않음)
import { it } from 'vitest';
import { Rng } from '../src/game/rng';
import { SAMPLE_HEROES } from '../src/game/samples';
import { autoDeck, buildDeck, type SummonCard } from '../src/summon/card';
import { playSummonGame } from '../src/summon/sim';
import type { SummonAiLevel } from '../src/summon/ai';

const N = Number(process.env.N ?? 200);
it('summon balance report', { timeout: 3_600_000 }, () => {
  const rng = new Rng(4242);
  const randomDeck = (): SummonCard[] => {
    const pool = rng.shuffle([...SAMPLE_HEROES]).slice(0, 12);
    return buildDeck(autoDeck(pool), pool);
  };
  const t0 = Date.now();
  for (const lv of [['normal', 'easy']] as [SummonAiLevel, SummonAiLevel][]) {
    let w = 0;
    const n = Math.round(N / 3);
    for (let i = 0; i < n; i++) if (playSummonGame([randomDeck(), randomDeck()], lv, rng.int(1e9)).winner === 0) w++;
    console.log(`${lv[0]} vs ${lv[1]}: 승 ${((100 * w) / n).toFixed(0)}%`);
  }
  let firstWins = 0, draws = 0, rounds = 0;
  const bySkill = new Map<string, [number, number]>();
  const byRole = new Map<string, [number, number]>();
  for (let i = 0; i < N; i++) {
    const decks: [SummonCard[], SummonCard[]] = [randomDeck(), randomDeck()];
    const r = playSummonGame(decks, ['normal', 'normal'], rng.int(1e9));
    rounds += r.rounds;
    if (r.winner === 'draw') { draws++; continue; }
    if (r.winner === r.first) firstWins++;
    decks.forEach((d, side) => {
      const won = r.winner === side ? 1 : 0;
      for (const c of d) {
        for (const [m, k] of [[bySkill, c.skill], [byRole, c.role]] as const) {
          const v = m.get(k) ?? [0, 0];
          m.set(k, [v[0] + won, v[1] + 1]);
        }
      }
    });
  }
  console.log(`선공 승률 ${((100 * firstWins) / (N - draws)).toFixed(0)}%, 무승부 ${draws}, 평균 ${(rounds / N).toFixed(1)}라운드`);
  const fmt = (m: Map<string, [number, number]>) => [...m].map(([k, [w, n]]) => `${k} ${((100 * w) / n).toFixed(0)}%`).join(' · ');
  console.log('역할(카드 기준):', fmt(byRole));
  console.log('필살기(카드 기준):', fmt(bySkill));
  console.log(`(${((Date.now() - t0) / 1000).toFixed(0)}초)`);
});
