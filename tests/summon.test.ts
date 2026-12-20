import { describe, expect, it } from 'vitest';
import { makeHero } from '../src/game/hero';
import { SAMPLE_HEROES } from '../src/game/samples';
import type { Role } from '../src/game/types';
import { autoDeck, budgetOf, buildDeck, DECK_SIZE, heroToCard, SWIFT_PRICE, validateDeck, type SummonCard } from '../src/summon/card';
import { apply, attackTargets, createGame, IllegalAction, legalActions, powerOf, SUMMON_RULES, type Side, type SummonState, type Unit } from '../src/summon/engine';
import { playSummonGame } from '../src/summon/sim';

const card = (id: string, o: Partial<SummonCard> = {}): SummonCard => ({
  id, heroId: id, name: id, cost: 1, atk: 2, hp: 3, swift: false, role: 'striker', element: 'neutral', skill: 'smite', tags: [], ...o,
});
const deck = (p: string) => Array.from({ length: DECK_SIZE }, (_, i) => card(`${p}${i}`));

/** 바꾸기까지 끝내고 선공의 첫 턴에서 시작 */
function start(seed = 1): SummonState {
  let s = createGame({ name: 'A', deck: deck('a') }, { name: 'B', deck: deck('b') }, seed);
  s = apply(s, { t: 'mulligan', side: 0, replace: [] }).state;
  return apply(s, { t: 'mulligan', side: 1, replace: [] }).state;
}
function put(s: SummonState, side: Side, slot: number, c: SummonCard, ready = true): Unit {
  const u: Unit = { uid: `t${side}${slot}`, card: c, hp: c.hp, maxHp: c.hp, bonusAtk: 0, attacksLeft: ready ? 1 : 0, attacksMade: 0, skillUsed: false, awakened: false, shield: 0, charged: false, bound: false, stunned: false, taunt: false, reflect: false };
  s.players[side].board[slot] = u;
  return u;
}

describe('소환 대전 카드 변환', () => {
  it('같은 코스트면 어떤 캐릭터든 예산이 같다', () => {
    for (const h of SAMPLE_HEROES) {
      for (let c = 1; c <= 7; c++) {
        const k = heroToCard(h, c);
        expect(k.atk + k.hp + (k.swift ? SWIFT_PRICE : 0) + (k.trait?.cost ?? 0)).toBe(budgetOf(c));
        expect(k.hp).toBeGreaterThanOrEqual(1);
        expect(heroToCard(h, c)).toEqual(k);
      }
    }
  });

  it('힘형 사진은 체력형보다 힘이 높다', () => {
    const mk = (id: string, w: { hp: number; pow: number; spd: number }) => makeHero({ id, name: id, art: { kind: 'emoji', emoji: '🙂', bg: '#000' }, role: 'striker', element: 'neutral', skill: 'smite', weights: w, trait: null });
    const pow = heroToCard(mk('p', { hp: 1, pow: 5, spd: 0.1 }), 5);
    const tank = heroToCard(mk('t', { hp: 5, pow: 1, spd: 0.1 }), 5);
    expect(pow.atk).toBeGreaterThan(tank.atk);
    expect(tank.hp).toBeGreaterThan(pow.hp);
    expect(heroToCard(mk('s', { hp: 1, pow: 1, spd: 5 }), 3).swift).toBe(true);
  });

  it('덱은 24장, 같은 캐릭터 2장까지', () => {
    const entries = autoDeck(SAMPLE_HEROES);
    expect(validateDeck(entries)).toEqual([]);
    expect(buildDeck(entries, SAMPLE_HEROES)).toHaveLength(24);
    expect(validateDeck(entries.slice(1)).map((p) => p.code)).toContain('size');
    const three = [...entries.slice(3), ...Array(3).fill({ heroId: 'x', cost: 2 })];
    expect(validateDeck(three).map((p) => p.code)).toContain('copies');
  });
});

describe('소환 대전 규칙', () => {
  it('선공 3장·후공 4장, 첫 턴 소환력 1, 후공은 첫 두 턴 +1', () => {
    const s0 = createGame({ name: 'A', deck: deck('a') }, { name: 'B', deck: deck('b') }, 3);
    expect(s0.players[s0.first].hand).toHaveLength(3);
    expect(s0.players[s0.first === 0 ? 1 : 0].hand).toHaveLength(4);
    let s = apply(s0, { t: 'mulligan', side: 0, replace: [0, 1] }).state;
    s = apply(s, { t: 'mulligan', side: 1, replace: [] }).state;
    const f = s.first;
    expect(s.active).toBe(f);
    expect(s.players[f].energy).toBe(1);
    expect(s.players[f].hand).toHaveLength(4);
    s = apply(s, { t: 'end' }).state;
    expect(s.players[s.active].energy).toBe(2);
  });

  it('소환한 턴에는 공격 못 하고, 신속은 가능', () => {
    let s = start();
    const side = s.active;
    s.players[side].hand = [card('slow'), card('fast', { swift: true })];
    s.players[side].energy = 2;
    s = apply(s, { t: 'summon', hand: 0, slot: 0 }).state;
    s = apply(s, { t: 'summon', hand: 0, slot: 1 }).state;
    expect(attackTargets(s, side, 0)).toEqual([]);
    expect(attackTargets(s, side, 1).some((t) => t.kind === 'face')).toBe(true);
  });

  it('맞섬: 맞은편에 적이 있으면 소환사를 칠 수 없다', () => {
    const s = start();
    const me = s.active;
    const foe = (1 - me) as Side;
    put(s, me, 0, card('m'));
    put(s, foe, 0, card('f'));
    const ts = attackTargets(s, me, 0);
    expect(ts.some((t) => t.kind === 'face')).toBe(false);
    expect(() => apply(s, { t: 'attack', slot: 0, target: { kind: 'face', side: foe } })).toThrow(IllegalAction);
    put(s, me, 1, card('m2'));
    expect(attackTargets(s, me, 1).some((t) => t.kind === 'face')).toBe(true);
  });

  it('엄호: 수호 옆 아군은 대상으로 고를 수 없다', () => {
    const s = start();
    const me = s.active;
    const foe = (1 - me) as Side;
    put(s, me, 3, card('m'));
    put(s, foe, 1, card('g', { role: 'guardian' as Role }));
    put(s, foe, 2, card('x'));
    const ts = attackTargets(s, me, 3);
    expect(ts).toContainEqual({ kind: 'unit', side: foe, slot: 1 });
    expect(ts).not.toContainEqual({ kind: 'unit', side: foe, slot: 2 });
  });

  it('엄호: 수호끼리는 서로 지켜 주지 않아 네 칸이 다 차도 공격이 막히지 않는다', () => {
    const s = start();
    const me = s.active;
    const foe = (1 - me) as Side;
    put(s, me, 0, card('m'));
    put(s, foe, 0, card('t', { role: 'tactician' as Role }));
    put(s, foe, 1, card('g1', { role: 'guardian' as Role }));
    put(s, foe, 2, card('g2', { role: 'guardian' as Role }));
    put(s, foe, 3, card('g3', { role: 'guardian' as Role }));
    const ts = attackTargets(s, me, 0);
    expect(ts).toEqual([1, 2, 3].map((slot) => ({ kind: 'unit', side: foe, slot })));
  });

  it('공격은 서로 힘만큼 주고받고, 상성 +1', () => {
    const s = start();
    const me = s.active;
    const foe = (1 - me) as Side;
    put(s, me, 0, card('m', { atk: 3, hp: 5, element: 'fire' }));
    put(s, foe, 0, card('f', { atk: 2, hp: 9, element: 'forest' }));
    const after = apply(s, { t: 'attack', slot: 0, target: { kind: 'unit', side: foe, slot: 0 } }).state;
    expect(after.players[foe].board[0]!.hp).toBe(9 - 4);
    expect(after.players[me].board[0]!.hp).toBe(5 - 2);
  });

  it('돌파: 돌격이 맞은편 적을 쓰러뜨리면 남은 피해가 소환사에게', () => {
    const s = start();
    const me = s.active;
    const foe = (1 - me) as Side;
    put(s, me, 2, card('m', { atk: 5, hp: 5, role: 'striker' }));
    put(s, foe, 2, card('f', { atk: 1, hp: 2 }));
    const after = apply(s, { t: 'attack', slot: 2, target: { kind: 'unit', side: foe, slot: 2 } }).state;
    expect(after.players[foe].board[2]).toBeNull();
    expect(after.players[foe].hp).toBe(SUMMON_RULES.leaderHp - 3);
    expect(after.players[foe].momentum).toBe(s.players[foe].momentum + 1); // 쓰러지면 기세 +1
  });

  it('각성: 체력이 절반 이하가 되면 힘 +1', () => {
    const s = start();
    const me = s.active;
    const foe = (1 - me) as Side;
    put(s, me, 0, card('m', { atk: 3, hp: 9 }));
    put(s, foe, 0, card('f', { atk: 1, hp: 6 }));
    const after = apply(s, { t: 'attack', slot: 0, target: { kind: 'unit', side: foe, slot: 0 } }).state;
    expect(after.players[foe].board[0]!.awakened).toBe(true);
    expect(powerOf(after, foe, 0)).toBe(2);
  });

  it('각인은 턴에 한 번, 기세 +2', () => {
    let s = start();
    const m = s.players[s.active].momentum;
    s = apply(s, { t: 'engrave', hand: 0 }).state;
    expect(s.players[s.active].momentum).toBe(m + 2);
    expect(legalActions(s).some((a) => a.t === 'engrave')).toBe(false);
  });

  it('필살기: 일격은 힘×2 피해, 기세를 씀', () => {
    const s = start();
    const me = s.active;
    const foe = (1 - me) as Side;
    put(s, me, 0, card('m', { atk: 3, hp: 3, skill: 'smite', role: 'striker' }));
    put(s, foe, 1, card('f', { atk: 1, hp: 9 }));
    s.players[me].momentum = 5;
    const after = apply(s, { t: 'skill', slot: 0, target: { kind: 'unit', side: foe, slot: 1 } }).state;
    expect(after.players[foe].board[1]!.hp).toBe(3);
    expect(after.players[me].momentum).toBe(0);
  });

  it('덱이 비면 뽑을 때마다 2, 3, 4… 피해', () => {
    let s = start();
    s.players[0].deck = [];
    s.players[1].deck = [];
    const next = s.active === 0 ? 1 : 0;
    s = apply(s, { t: 'end' }).state;
    expect(s.players[next].hp).toBe(SUMMON_RULES.leaderHp - 2);
    s = apply(s, { t: 'end' }).state;
    s = apply(s, { t: 'end' }).state;
    expect(s.players[next].hp).toBe(SUMMON_RULES.leaderHp - 5);
  });

  it('AI끼리 샘플 덱으로 두면 판이 끝나고 양쪽 다 이길 수 있다', () => {
    const d = buildDeck(autoDeck(SAMPLE_HEROES), SAMPLE_HEROES);
    const wins = [0, 0];
    let rounds = 0;
    for (let i = 0; i < 30; i++) {
      const r = playSummonGame([d, d], ['normal', 'normal'], i + 1);
      if (r.winner !== 'draw') wins[r.winner]++;
      rounds += r.rounds;
    }
    expect(wins[0]).toBeGreaterThan(3);
    expect(wins[1]).toBeGreaterThan(3);
    expect(rounds / 30).toBeGreaterThan(4);
    expect(rounds / 30).toBeLessThan(25);
  });
});

describe('소환 대전 v0.45', () => {
  it('샘플 덱 4개는 모두 규칙에 맞는 24장', async () => {
    const { SAMPLE_DECKS, sampleDeckEntries } = await import('../src/summon/samples');
    const { validateDeck } = await import('../src/summon/card');
    for (const d of SAMPLE_DECKS) expect(validateDeck(sampleDeckEntries(d))).toEqual([]);
  });
  it('어려움 AI도 판을 끝까지 둔다', async () => {
    const d = buildDeck(autoDeck(SAMPLE_HEROES), SAMPLE_HEROES);
    const r = playSummonGame([d, d], ['hard', 'normal'], 3);
    expect(r.winner).not.toBeNull();
  });
  it('같은 코스트 카드는 힘+체력(+신속 2, 특성 가격) 합이 예산과 같다', async () => {
    const { budgetOf, heroToCard, SWIFT_PRICE } = await import('../src/summon/card');
    for (const h of SAMPLE_HEROES)
      for (let c = 1; c <= 7; c++) {
        const k = heroToCard(h, c);
        expect(k.atk + k.hp + (k.swift ? SWIFT_PRICE : 0) + (k.trait?.cost ?? 0)).toBe(budgetOf(c));
      }
  });
});

describe('초보자 힌트', () => {
  it('내 턴이면 추천 수와 가능한 행동을 주고, 추천 수는 규칙에 맞다', async () => {
    const { adviseTurn } = await import('../src/summon/advice');
    const d = buildDeck(autoDeck(SAMPLE_HEROES), SAMPLE_HEROES);
    let s = createGame({ name: 'A', deck: d }, { name: 'B', isAI: true, deck: d }, 11);
    s = apply(s, { t: 'mulligan', side: 0, replace: [] }).state;
    s = apply(s, { t: 'mulligan', side: 1, replace: [] }).state;
    for (let i = 0; i < 12 && s.winner === null; i++) {
      const a = adviseTurn(s, s.active)!;
      expect(a.title.length).toBeGreaterThan(0);
      expect(a.can.length).toBeGreaterThan(0);
      expect(() => apply(s, a.action)).not.toThrow();
      expect(adviseTurn(s, (1 - s.active) as Side)).toBeNull();
      s = apply(s, a.action).state;
    }
  });
});
