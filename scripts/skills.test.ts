// 필살기·역전 리포트: 필살기를 무작위로 다시 붙여 캐릭터 영향을 빼고 봅니다. N=1500 npx vitest run scripts/skills.test.ts (CI에서는 돌리지 않음)
// 실험용 환경 변수: V(RULES 덮어쓰기), SN(SKILL_NUM), SK(SKILLS 비용 등), SEED
import { it } from 'vitest';
import { Rng } from '../src/game/rng';
import { SAMPLE_HEROES } from '../src/game/samples';
import { playGame, randomTeam } from '../src/game/sim';
import { RULES, SKILL_NUM } from '../src/game/battle';
import { SKILLS, SKILL_IDS } from '../src/game/skills';
import type { Hero } from '../src/game/types';

const N = Number(process.env.N ?? 400);
const V = JSON.parse(process.env.V ?? '{}');
const SK = JSON.parse(process.env.SK ?? '{}');
it('exp', { timeout: 3_600_000 }, () => {
  Object.assign(RULES, V);
  Object.assign(SKILL_NUM, JSON.parse(process.env.SN ?? '{}'));
  for (const [k, v] of Object.entries(SK)) Object.assign((SKILLS as any)[k], v);
  const rng = new Rng(Number(process.env.SEED ?? 777));
  const t0 = Date.now();
  const tally = new Map<string, [number, number]>();
  const add = (k: string, won: boolean) => { const t = tally.get(k) ?? [0, 0]; t[0] += won ? 1 : 0; t[1]++; tally.set(k, t); };
  let judged = 0, rounds = 0, decided = 0, cbMid = 0, cbKo = 0, cb6 = 0, guards = 0, orders = 0, skillUse = new Map<string, number>();
  for (let i = 0; i < N; i++) {
    // 필살기를 무작위로 다시 붙여서, 캐릭터 스탯과 필살기 효과를 떼어 놓고 봐요
    const re = (t: Hero[]) => (process.env.RAND_SKILL === '0' ? t : t.map((h) => ({ ...h, skill: SKILL_IDS[rng.int(SKILL_IDS.length)] })));
    const g = playGame([re(randomTeam(SAMPLE_HEROES, rng)), re(randomTeam(SAMPLE_HEROES, rng))], ['normal', 'normal'], rng.int(1e9));
    rounds += g.rounds;
    if (g.final.endReason === 'hp') judged++;
    for (const r of g.final.reports) for (const os of r.orders) for (const o of os) if (o) { orders++; if (o.kind === 'guard') guards++; }
    if (g.winner === 'draw') continue;
    decided++;
    if (g.comeback) cb6++;
    if (g.comebackMid) cbMid++;
    if (g.comebackKo) cbKo++;
    for (const side of [0, 1] as const) {
      const won = g.winner === side;
      const sd = g.final.sides[side];
      for (const u of [...sd.stage, sd.bench, ...sd.fallen]) if (u) { add('skill:' + u.hero.skill, won); add('role:' + u.hero.role, won); }
    }
  }
  const line = [...tally.entries()].sort().map(([k, [w, n]]) => `${k.replace('skill:', '').replace('role:', '@')} ${(100 * w / n).toFixed(0)}`).join(' ');
  console.log(`RESULT ${process.env.TAG ?? ''} rounds ${(rounds / N).toFixed(1)} judged ${(100 * judged / N).toFixed(0)}% cb6 ${(100 * cb6 / decided).toFixed(0)} cbMid ${(100 * cbMid / decided).toFixed(0)} cbKo ${(100 * cbKo / decided).toFixed(0)} guard ${(100 * guards / orders).toFixed(0)}% | ${line} | ${((Date.now() - t0) / 1000).toFixed(0)}s`);
});
