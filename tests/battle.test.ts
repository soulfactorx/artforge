import { describe, expect, it } from 'vitest';
import { createBattle, legalOrders, resolveRound, validateOrders, type BattleState, type Orders } from '../src/game/battle';
import { makeHero } from '../src/game/hero';
import type { Hero, Role, SkillId } from '../src/game/types';
import { allowedEffects, options, TRIGGERS, traitFromSeed, type Trait, type TraitTrigger } from '../src/game/traits';
import { BUDGET } from '../src/game/hero';

const h = (id: string, o: { role?: Role; hp?: number; pow?: number; spd?: number; skill?: SkillId; tags?: string[]; trait?: Trait } = {}): Hero => ({
  ...makeHero({ id, name: id, art: { kind: 'emoji', emoji: '🙂', bg: '#000' }, role: o.role ?? 'striker', element: 'neutral', skill: o.skill ?? 'smite', tags: o.tags, trait: o.trait ?? null }),
  hp: o.hp ?? 20,
  pow: o.pow ?? 3,
  spd: o.spd ?? 2,
});
const team = (p: string, o: Parameters<typeof h>[1][] = []) => [0, 1, 2, 3].map((i) => h(`${p}${i}`, o[i] ?? {}));
const start = (a = team('a'), b = team('b')) => createBattle({ name: 'A', heroes: a }, { name: 'B', heroes: b }, 7);
const F = { kind: 'focus' } as const;
const all = (o: Orders[number]): Orders => [o, o, o];
const hpOf = (s: BattleState, side: 0 | 1, slot: number) => s.sides[side].stage[slot]!.hp;

describe('3인 지휘전 규칙', () => {
  it('공격은 POW만큼 피해를 주고, 돌격은 집중 중인 대상에게 +2', () => {
    const s0 = start();
    const { state } = resolveRound(s0, [{ kind: 'attack', target: 0 }, F, F], all(F));
    expect(hpOf(state, 1, 0)).toBe(20 - 3 - 2); // 돌격 +2
    expect(state.sides[0].momentum).toBe(4);
    expect(state.sides[1].momentum).toBe(6);
  });

  it('막기는 첫 공격을 0으로 만들고 반격 1, 수호는 반격 POW', () => {
    const s0 = start(team('a'), team('b', [{ role: 'guardian', pow: 4 }]));
    const { state, report } = resolveRound(s0, [{ kind: 'attack', target: 0 }, { kind: 'attack', target: 0 }, F], [{ kind: 'guard', target: 0 }, F, F]);
    // 첫 공격 0, 두 번째 공격 3 + 연계 없음(첫 공격이 피해 0이라)
    expect(hpOf(state, 1, 0)).toBe(17);
    expect(hpOf(state, 0, 0)).toBe(16);
    expect(report.events.some((e) => e.t === 'counter' && e.amount === 4)).toBe(true);
  });

  it('2라운드 연속 막으면 절반만 막는다', () => {
    let s = start();
    s = resolveRound(s, all(F), [{ kind: 'guard', target: 0 }, F, F]).state;
    s = resolveRound(s, [{ kind: 'attack', target: 0 }, F, F], [{ kind: 'guard', target: 0 }, F, F]).state;
    // 집중 +3으로 6, 절반 3
    expect(hpOf(s, 1, 0)).toBe(17);
  });

  it('집중하면 다음 공격 +3', () => {
    let s = start();
    s = resolveRound(s, all(F), all({ kind: 'guard', target: 1 })).state;
    s = resolveRound(s, [{ kind: 'attack', target: 2 }, F, F], [{ kind: 'guard', target: 1 }, { kind: 'guard', target: 1 }, { kind: 'guard', target: 1 }]).state;
    expect(hpOf(s, 1, 2)).toBe(14);
  });

  it('빠른 쪽이 먼저 쓰러뜨리면 느린 쪽은 행동하지 못하고, 같은 속도는 동시에 친다', () => {
    const fast = team('a', [{ spd: 5, pow: 6 }]);
    const slow = team('b', [{ spd: 1, hp: 6, pow: 6 }]);
    const { state } = resolveRound(start(fast, slow), [{ kind: 'attack', target: 0 }, F, F], [{ kind: 'attack', target: 0 }, F, F]);
    expect(hpOf(state, 0, 0)).toBe(20);
    expect(state.sides[1].ko).toBe(1);
    const same = resolveRound(start(team('a', [{ hp: 6, pow: 6 }]), team('b', [{ hp: 6, pow: 6 }])), [{ kind: 'attack', target: 0 }, F, F], [{ kind: 'attack', target: 0 }, F, F]).state;
    expect(same.sides[0].ko).toBe(1);
    expect(same.sides[1].ko).toBe(1);
  });

  it('같은 적을 두 번째로 때리면 연계 +1, 이웃한 인연이면 +2', () => {
    const plain = resolveRound(start(), [{ kind: 'attack', target: 1 }, { kind: 'attack', target: 1 }, F], all({ kind: 'guard', target: 0 })).state;
    expect(hpOf(plain, 1, 1)).toBe(20 - 3 - 4);
    const bonded = team('a', [{ tags: ['바다'] }, { tags: ['바다'] }]);
    const s = resolveRound(start(bonded), [{ kind: 'attack', target: 1 }, { kind: 'attack', target: 1 }, F], all({ kind: 'guard', target: 0 })).state;
    expect(hpOf(s, 1, 1)).toBe(20 - 3 - 5);
  });

  it('교대: 돌격형은 들어오며 2 피해, 나간 캐릭터는 대기석에서 회복', () => {
    const a = team('a', [{}, {}, {}, { role: 'striker' }]);
    let s = resolveRound(start(), all(F), [{ kind: 'attack', target: 0 }, F, F]).state;
    expect(hpOf(s, 0, 0)).toBe(15); // 돌격 +2
    s = start(a);
    s = resolveRound(s, all(F), [{ kind: 'attack', target: 0 }, F, F]).state;
    const before = hpOf(s, 1, 0);
    s = resolveRound(s, [{ kind: 'swap' }, F, F], all(F)).state;
    expect(s.sides[0].stage[0]!.hero.id).toBe('a3');
    expect(s.sides[0].bench!.hp).toBe(15 + 2);
    expect(hpOf(s, 1, 0)).toBe(before - 2);
  });

  it('HP가 절반 이하가 되면 각성해 필살기 비용이 1 줄어든다', () => {
    let s = start(team('a', [{ hp: 14 }]), team('b', [{ pow: 6, spd: 5 }]));
    s = resolveRound(s, all(F), all(F)).state;
    s = resolveRound(s, all({ kind: 'guard', target: 1 }), [{ kind: 'attack', target: 0 }, F, F]).state;
    expect(s.sides[0].stage[0]!.awakened).toBe(true);
  });

  it('기세가 모자라면 필살기를 쓸 수 없다', () => {
    const s = start();
    expect(legalOrders(s, 0, 0).some((o) => o.kind === 'skill')).toBe(false);
    expect(validateOrders(s, 0, [{ kind: 'skill', target: 0 }, F, F])).not.toBeNull();
  });

  it('일격은 POW×2, 쓰러진 캐릭터 자리는 대기석이 채우고, 3명을 쓰러뜨리면 이긴다', () => {
    let s = start(team('a', [{ skill: 'smite', pow: 6, spd: 5 }]), team('b', [{ hp: 10 }, { hp: 10 }, { hp: 10 }, { hp: 10 }]));
    s.sides[0].momentum = 6;
    s = resolveRound(s, [{ kind: 'skill', target: 0 }, F, F], all(F)).state;
    expect(s.sides[1].ko).toBe(1);
    expect(s.sides[1].stage[0]!.hero.id).toBe('b3');
    expect(s.sides[0].momentum).toBe(6 - 5 + 2 + 2);
    s.sides[1].stage.forEach((u) => (u!.hp = 1));
    s = resolveRound(s, [{ kind: 'attack', target: 0 }, { kind: 'attack', target: 1 }, { kind: 'attack', target: 2 }], all(F)).state;
    expect(s.winner).toBe(0);
  });

  it('집중한 힘은 공격할 때까지 남는다', () => {
    let s = start();
    s = resolveRound(s, all(F), all(F)).state;
    s = resolveRound(s, all({ kind: 'guard', target: 1 }), all(F)).state;
    expect(s.sides[0].stage[0]!.charged).toBe(true);
    s = resolveRound(s, [{ kind: 'attack', target: 0 }, { kind: 'guard', target: 1 }, { kind: 'guard', target: 1 }], all({ kind: 'guard', target: 2 })).state;
    expect(s.sides[0].stage[0]!.charged).toBe(false);
  });

  it('12라운드가 끝나면 남은 HP 합으로 판정한다', () => {
    let s = start();
    for (let i = 0; i < 12 && s.winner === null; i++) s = resolveRound(s, [{ kind: 'attack', target: 0 }, { kind: 'guard', target: 1 }, { kind: 'guard', target: 2 }], all({ kind: 'guard', target: 1 })).state;
    expect(s.winner).not.toBeNull();
  });
});

import { previewStrike, threatMap } from '../src/game/predict';
import { battleHints } from '../src/game/hints';
describe('예상치와 힌트', () => {
  it('공격 예상: 평소 피해와 막혔을 때 피해·반격', () => {
    const s = createBattle({ name: 'A', heroes: team('a') }, { name: 'B', heroes: team('b') }, 3);
    const p = previewStrike(s, 0, 0, { kind: 'attack', target: 1 })!;
    expect(p.damage).toBe(3);
    expect(p.guarded).toEqual({ damage: 0, counter: 1 });
    expect(p.kills).toBe(false);
  });
  it('위협: 상대 셋이 한 캐릭터를 노릴 때 최대 피해(연계 포함)', () => {
    const s = createBattle({ name: 'A', heroes: team('a') }, { name: 'B', heroes: team('b') }, 3);
    expect(threatMap(s, 0).get(s.sides[0].stage[0]!.uid)).toBe(3 + 4 + 4);
  });
  it('힌트가 나온다', () => {
    const s = createBattle({ name: 'A', heroes: team('a') }, { name: 'B', heroes: team('b') }, 3);
    expect(battleHints(s, 0).length).toBeGreaterThan(0);
  });
});

describe('고유 특성', () => {
  const T = (trigger: Trait['trigger'], effect: Trait['effect'], amount: number): Trait => ({ trigger, effect, amount, cost: 1 });
  it('모든 조건·효과 조합에 0~2포인트 선택지가 있다', () => {
    for (const t of Object.keys(TRIGGERS) as TraitTrigger[])
      for (const e of allowedEffects(t)) {
        const o = options(t, e);
        expect(o.length, `${t}/${e}`).toBeGreaterThan(0);
        for (const x of o) expect(x.cost).toBeGreaterThanOrEqual(0), expect(x.cost).toBeLessThanOrEqual(2);
      }
  });
  it('특성 가격만큼 스탯 포인트가 줄어든다', () => {
    const hero = makeHero({ id: 'x', name: 'x', art: { kind: 'emoji', emoji: '🙂', bg: '#000' }, role: 'striker', element: 'fire', skill: 'smite' });
    const t = hero.trait!;
    expect(hero.alloc.hp + hero.alloc.pow + hero.alloc.spd).toBe(BUDGET - t.cost);
    expect(traitFromSeed('x')).toEqual(t);
  });
  it('처음 무대에 설 때 기세', () => {
    const s = resolveRound(start(team('a', [{ trait: T('start', 'momentum', 2) }])), all({ kind: 'guard', target: 1 }), all(F)).state;
    expect(s.sides[0].momentum).toBe(2);
  });
  it('공격으로 피해를 주면 회복, 맞으면 보호막', () => {
    let s = start(team('a', [{ trait: T('hit', 'heal', 2), hp: 20 }]), team('b', [{ trait: T('start', 'shield', 2) }]));
    s.sides[0].stage[0]!.hp = 10;
    s = resolveRound(s, [{ kind: 'attack', target: 0 }, F, F], all(F)).state;
    // 보호막 2가 피해 3+2(돌격, 상대 집중) 중 2를 막음
    expect(hpOf(s, 1, 0)).toBe(20 - 3);
    expect(hpOf(s, 0, 0)).toBe(12);
  });
  it('적을 쓰러뜨리면 이번 대전 동안 힘 +1', () => {
    let s = start(team('a', [{ trait: T('kill', 'power', 1), spd: 5 }]), team('b', [{ hp: 2 }]));
    s = resolveRound(s, [{ kind: 'attack', target: 0 }, F, F], all(F)).state;
    expect(s.sides[0].stage[0]!.bonusPow).toBe(1);
  });

  it('배수진: 한 명만 더 쓰러지면 지는 편의 공격 +2', () => {
    const s0 = start();
    s0.sides[0].ko = 2;
    const { state, report } = resolveRound(s0, [{ kind: 'attack', target: 1 }, F, F], all(F));
    const hit = report.events.find((e) => e.t === 'hit');
    expect(hit && hit.t === 'hit' && hit.tags.includes('배수진 +2')).toBe(true);
    expect(hpOf(state, 1, 1)).toBe(20 - 3 - 2 - 2); // POW 3 + 돌격 2 + 배수진 2
  });

  it('연타 두 번째 타격에는 집중 보너스가 다시 붙지 않는다', () => {
    let s = start(team('a', [{ skill: 'double', pow: 4 }]));
    s = resolveRound(s, all(F), all(F)).state; // 집중 → 충전, 기세 6
    const { report } = resolveRound(s, [{ kind: 'skill', target: 0 }, F, F], all(F));
    const hits = report.events.filter((e) => e.t === 'hit') as Extract<(typeof report.events)[number], { t: 'hit' }>[];
    expect(hits.length).toBe(2);
    expect(hits[0].tags.some((t) => t.startsWith('집중'))).toBe(true);
    expect(hits[1].tags.some((t) => t.startsWith('집중'))).toBe(false);
    expect(hits[1].tags.includes('연계 +1')).toBe(false);
  });
});
