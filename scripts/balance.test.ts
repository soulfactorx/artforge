// 밸런스 리포트: npx vitest run scripts/balance.test.ts (CI에서는 돌리지 않음)
import { it } from 'vitest';
import type { AiLevel } from '../src/game/ai';
import { Rng } from '../src/game/rng';
import { SAMPLE_HEROES } from '../src/game/samples';
import { playGame, randomTeam } from '../src/game/sim';
import { makeHero } from '../src/game/hero';
import { SKILL_IDS } from '../src/game/skills';
import type { Hero } from '../src/game/types';

const N = Number(process.env.N ?? 300);
it('balance report', { timeout: 3_600_000 }, () => {
  const rng = new Rng(12345);
  const stat = (lv: [AiLevel, AiLevel], n: number, pool: Hero[] = SAMPLE_HEROES) => {
    const res = [];
    for (let i = 0; i < n; i++) res.push(playGame([randomTeam(pool, rng), randomTeam(pool, rng)], lv, rng.int(1e9)));
    return res;
  };
  const t0 = Date.now();
  // 1) 실력 차이: 보통/어려움 vs 쉬움
  for (const lv of [['normal', 'easy'], ['hard', 'easy'], ['hard', 'normal']] as [AiLevel, AiLevel][]) {
    const r = stat(lv, Math.round(N / 3));
    const w = r.filter((x) => x.winner === 0).length, d = r.filter((x) => x.winner === 'draw').length;
    console.log(`${lv[0]} vs ${lv[1]}: 승 ${(100 * w / r.length).toFixed(0)}% 무 ${(100 * d / r.length).toFixed(0)}%`);
  }
  // 2) 같은 실력끼리: 라운드 수, 역전율, 역할/필살기/스탯 모양별 승률
  const r = stat(['normal', 'normal'], N);
  const rounds = r.map((x) => x.rounds);
  console.log(`normal mirror: 평균 라운드 ${(rounds.reduce((a, b) => a + b, 0) / r.length).toFixed(1)}, 판정승 ${(100 * r.filter((x) => x.final.endReason === 'hp').length / r.length).toFixed(0)}%, 역전 ${(100 * r.filter((x) => x.comeback).length / r.filter(x=>x.winner!=='draw').length).toFixed(0)}%, 0쪽 승 ${(100 * r.filter((x) => x.winner === 0).length / r.length).toFixed(0)}% 1쪽 승 ${(100 * r.filter((x) => x.winner === 1).length / r.length).toFixed(0)}%`);
  const tally = new Map<string, [number, number]>();
  const add = (k: string, won: boolean) => { const t = tally.get(k) ?? [0, 0]; t[0] += won ? 1 : 0; t[1]++; tally.set(k, t); };
  for (const g of r) {
    if (g.winner === 'draw') continue;
    for (const side of [0, 1] as const) {
      const won = g.winner === side;
      const sd = g.final.sides[side];
      for (const u of [...sd.stage, sd.bench, ...sd.fallen]) {
        if (!u) continue;
        add('role:' + u.hero.role, won);
        add('skill:' + u.hero.skill, won);
        const a = u.hero.alloc; const top = a.hp >= a.pow && a.hp >= a.spd ? 'hp' : a.pow >= a.spd ? 'pow' : 'spd';
        add('shape:' + top, won);
      }
    }
  }
  console.log([...tally.entries()].sort().map(([k, [w, n]]) => `${k.padEnd(16)} ${(100 * w / n).toFixed(0)}% (${n})`).join('\n'));
  // 3) 극단 팀 비교 (같은 역할·필살기 분포, 스탯 모양만 다름)
  const shaped = (w: [number, number, number]) => SAMPLE_HEROES.map((h) => makeHero({ ...h, id: h.id + w.join(''), weights: { hp: w[0], pow: w[1], spd: w[2] }, alloc: undefined }));
  const pools = { tank: shaped([1, 0, 0]), power: shaped([0, 1, 0]), speed: shaped([0, 0, 1]), mix: shaped([1, 1, 1]) };
  const names = Object.keys(pools) as (keyof typeof pools)[];
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
    let w = 0, n = 0;
    for (let k = 0; k < N / 6; k++) {
      const flip = k % 2 === 1;
      const A = randomTeam(pools[names[i]], rng), B = randomTeam(pools[names[j]], rng);
      const g = playGame(flip ? [B, A] : [A, B], ['normal', 'normal'], rng.int(1e9));
      if (g.winner === 'draw') continue;
      n++;
      if ((g.winner === 0) !== flip) w++;
    }
    console.log(`${names[i]} vs ${names[j]}: ${(100 * w / n).toFixed(0)}%`);
  }
  console.log('skills', SKILL_IDS.length, 'time', ((Date.now() - t0) / 1000).toFixed(0), 's');
});
