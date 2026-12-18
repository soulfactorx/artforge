// 고유 특성 밸런스 리포트: 특성 가격이 맞는지(특성 팀 vs 같은 캐릭터 특성 없는 팀), 조건·효과별 승률
import { it } from 'vitest';
import { makeHero } from '../src/game/hero';
import { Rng } from '../src/game/rng';
import { SAMPLE_HEROES } from '../src/game/samples';
import { playGame, randomTeam } from '../src/game/sim';
import { traitFromSeed } from '../src/game/traits';
import type { Hero } from '../src/game/types';

const N = Number(process.env.N ?? 200);
it('trait report', { timeout: 3_600_000 }, () => {
  const rng = new Rng(777);
  const withTrait: Hero[] = [];
  const plain = new Map<string, Hero>();
  for (const h of SAMPLE_HEROES)
    for (let k = 0; k < 8; k++) {
      const id = `${h.id}#${k}`;
      const w = { hp: h.alloc.hp + 0.5, pow: h.alloc.pow + 0.5, spd: h.alloc.spd + 0.5 };
      const t = makeHero({ ...h, id, alloc: undefined, weights: w, trait: traitFromSeed(id) });
      withTrait.push(t);
      plain.set(id, makeHero({ ...h, id, alloc: undefined, weights: w, trait: null }));
    }
  // 1) 가격 검증: 같은 캐릭터, 한쪽만 특성
  let w = 0, n = 0;
  for (let i = 0; i < N; i++) {
    const A = randomTeam(withTrait, rng);
    const B = A.map((h) => plain.get(h.id)!);
    const flip = i % 2 === 1;
    const g = playGame(flip ? [B, A] : [A, B], ['normal', 'normal'], rng.int(1e9));
    if (g.winner === 'draw') continue;
    n++;
    if ((g.winner === 0) !== flip) w++;
  }
  console.log(`특성 있는 팀 vs 같은 캐릭터 특성 없는 팀: ${((100 * w) / n).toFixed(0)}% (${n}판)`);
  // 2) 조건·효과·가격별 승률(특성 팀끼리)
  const tally = new Map<string, [number, number]>();
  const add = (k: string, won: boolean) => {
    const t = tally.get(k) ?? [0, 0];
    t[0] += won ? 1 : 0;
    t[1]++;
    tally.set(k, t);
  };
  for (let i = 0; i < N * 2; i++) {
    const g = playGame([randomTeam(withTrait, rng), randomTeam(withTrait, rng)], ['normal', 'normal'], rng.int(1e9));
    if (g.winner === 'draw') continue;
    for (const side of [0, 1] as const) {
      const sd = g.final.sides[side];
      for (const u of [...sd.stage, sd.bench, ...sd.fallen]) {
        const t = u?.hero.trait;
        if (!t) continue;
        add('when:' + t.trigger, g.winner === side);
        add('do:' + t.effect, g.winner === side);
        add('cost:' + t.cost, g.winner === side);
      }
    }
  }
  console.log([...tally.entries()].sort().map(([k, [a, b]]) => `${k.padEnd(16)} ${((100 * a) / b).toFixed(0)}% (${b})`).join('\n'));
});
