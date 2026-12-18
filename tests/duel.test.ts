import { describe, expect, it } from 'vitest';
import { SQUAD_CHAR_DECKS } from '../src/data/squadSamples';
import { createDuel, duelCost, elementMult, fight, resolveFronts, skillOf, speedOf, DUEL_RULES, duelAiPick, playRound, validateDuelDeck, type DuelState, type DuelUnit } from '../src/engine/duel';
import type { Card } from '../src/engine/types';

const A = SQUAD_CHAR_DECKS[0].cards;
const B = SQUAD_CHAR_DECKS[1].cards;
const mk = (attack: number, health: number): Card => ({ ...A[0], attack, health });
const auto = (s: DuelState) => { while (s.winner === null) s = playRound(s, [duelAiPick(s, 0), duelAiPick(s, 1)]); return s; };

describe('한 장 대결(실험)', () => {
  it('맨 앞끼리 싸움: 남은 피해는 관통, 빈 필드면 생명력을 그대로 때림', () => {
    const u = (a: number, h: number) => ({ card: mk(a, h), hp: h });
    expect(fight(u(3, 4), u(2, 3))).toEqual({ after: [2, 0], lifeLost: [0, 0] });
    expect(fight(u(1, 2), u(4, 3))).toEqual({ after: [-2, 2], lifeLost: [2, 0] }); // 4 피해 중 2가 관통
    expect(fight(u(1, 4), u(1, 4))).toEqual({ after: [3, 3], lifeLost: [0, 0] });
    expect(fight(u(3, 2), null)).toEqual({ after: [2, 0], lifeLost: [0, 3] });
    expect(fight(null, null)).toEqual({ after: [0, 0], lifeLost: [0, 0] });
    expect(fight(u(1, 2), u(4, 3), false).lifeLost).toEqual([0, 0]);
  });

  it('낸 카드는 쓰러질 때까지 남고, 새 카드는 뒤에서 기다린다', () => {
    const t = { ...A[0], cost: 2 };
    const big = { ...t, attack: 1, health: 9 };
    const hit = { ...t, attack: 2, health: 9 };
    let s = createDuel({ ...DUEL_RULES, startPower: 10 }, { name: 'a', deck: Array(12).fill(big) }, { name: 'b', deck: Array(12).fill(hit) }, 1);
    s = playRound(s, [s.players[0].hand[0].iid, s.players[1].hand[0].iid]);
    expect(s.players[0].line.map((u) => u.hp)).toEqual([7]); // 2 맞음, 남음
    expect(s.players[1].line.map((u) => u.hp)).toEqual([8]);
    s = playRound(s, [s.players[0].hand[0].iid, null]);
    expect(s.players[0].line.length).toBe(2); // 새 카드는 뒤에서 대기
    expect(s.players[0].line[0].hp).toBeLessThan(9); // 앞 카드는 다친 채로 계속 싸움
    expect(s.players[0].line[1].hp).toBe(9);
    for (let i = 0; i < 12 && s.players[0].line.length === 2; i++) s = playRound(s, [null, null]);
    expect(s.players[0].line.length).toBe(1); // 앞 카드가 쓰러지고 뒤 카드가 앞으로
    expect(s.players[0].discard.length).toBe(1);
  });

  it('속성 상성: 화염>숲>해류>화염, 광휘↔그림자', () => {
    expect(elementMult('fire', 'forest')).toBe(1.5);
    expect(elementMult('forest', 'fire')).toBe(0.75);
    expect(elementMult('water', 'fire')).toBe(1.5);
    expect(elementMult('light', 'shadow')).toBe(1.5);
    expect(elementMult('shadow', 'light')).toBe(1.5);
    expect(elementMult('steel', 'fire')).toBe(1);
    const u = (element: Card['element'], a: number, h: number) => ({ card: { ...mk(a, h), element, keywords: [], effects: [] }, hp: h });
    expect(fight(u('fire', 2, 5), u('forest', 2, 5)).after).toEqual([3, 2]); // 2×1.5=3, 2×0.75=1.5→2
  });

  it('속도: 빠른 쪽이 먼저 때리고 쓰러뜨리면 반격 없음', () => {
    const fast = { ...mk(2, 2), element: 'steel' as const, keywords: [], effects: [] }; // 속도 4
    const slow = { ...mk(4, 2), element: 'steel' as const, keywords: [], effects: [] }; // 속도 3
    expect(speedOf(fast)).toBeGreaterThan(speedOf(slow));
    expect(fight({ card: fast, hp: 2 }, { card: slow, hp: 2 }).after).toEqual([2, 0]);
    expect(fight({ card: slow, hp: 2 }, { card: slow, hp: 2 }).after).toEqual([-2, -2]); // 같으면 동시에
  });

  it('스킬은 두 번 싸울 때마다 발동한다', () => {
    const base = { ...mk(1, 9), element: 'neutral' as const, keywords: [], effects: [] };
    expect(skillOf(base)).toBe('smash');
    const a: DuelUnit = { iid: 'a', card: base, hp: 9 };
    const b: DuelUnit = { iid: 'b', card: { ...base, element: 'steel' as const }, hp: 9 };
    expect(skillOf(b.card)).toBe('shield');
    resolveFronts([a, b]);
    expect([a.hp, b.hp]).toEqual([8, 8]);
    const r = resolveFronts([a, b]); // 두 번째: a 강타(2), b 보호막
    expect(r.events.filter((e) => e.kind === 'attack' && e.skill).length).toBe(2);
    expect(b.hp).toBe(6);
    expect(b.shield).toBe(true);
    const r3 = resolveFronts([a, b]); // b의 보호막이 a의 공격을 막음
    expect(r3.events.some((e) => e.kind === 'attack' && e.blocked)).toBe(true);
    expect(b.hp).toBe(6);
    const p: DuelUnit = { iid: 'p', card: { ...base, element: 'shadow' as const }, hp: 9 };
    const q: DuelUnit = { iid: 'q', card: base, hp: 9 };
    resolveFronts([p, q]);
    resolveFronts([p, q]); // 독
    expect(q.poison).toBe(1); // 바로 한 번 깎이고 1턴 남음
  });

  it('대결 코스트는 공격력·체력으로 정한다(원래 코스트의 효과값은 빼고)', () => {
    expect(duelCost(mk(1, 2))).toBe(1);
    expect(duelCost(mk(2, 3))).toBe(2);
    expect(duelCost(mk(3, 4))).toBe(3);
    expect(duelCost({ ...mk(2, 2), cost: 7 })).toBe(1);
  });

  it('줄이 꽉 차면 더 낼 수 없다', () => {
    const t = { ...A[0], cost: 0, attack: 0, health: 5 };
    let s = createDuel({ ...DUEL_RULES, startPower: 10 }, { name: 'a', deck: Array(12).fill(t) }, { name: 'b', deck: Array(12).fill(t) }, 1);
    for (let i = 0; i < DUEL_RULES.lineSize; i++) s = playRound(s, [s.players[0].hand[0].iid, null]);
    expect(s.players[0].line.length).toBe(DUEL_RULES.lineSize);
    expect(() => playRound(s, [s.players[0].hand[0].iid, null])).toThrow(/꽉 찼어요/);
  });

  it('캐릭터만 덱에 들어가고 손패 3장으로 시작', () => {
    const mixed = [...A, { ...A[0], category: 'spell' as const }];
    const s = createDuel(DUEL_RULES, { name: 'a', deck: mixed }, { name: 'b', deck: B }, 7);
    for (const p of s.players) {
      expect(p.hand.length).toBe(3);
      expect([...p.hand, ...p.deck].every((h) => h.card.category === 'character')).toBe(true);
    }
    expect(validateDuelDeck(A.slice(0, 5)).length).toBe(1);
    expect(validateDuelDeck(A)).toEqual([]);
  });

  it('힘: 코스트만큼 쓰고 매 턴 쌓이며, 낸 사람만 한 장 뽑는다', () => {
    const cheap = A.filter((c) => duelCost(c) === 1);
    const pricey = [{ ...A[0], attack: 5, health: 5 }]; // 대결 코스트 4
    const deck = [...cheap, ...cheap, ...cheap, ...cheap, ...cheap].slice(0, 20);
    const s = createDuel(DUEL_RULES, { name: 'a', deck }, { name: 'b', deck: pricey.concat(pricey, pricey, pricey) }, 3);
    const P = DUEL_RULES.startPower, G = DUEL_RULES.powerPerTurn;
    expect(s.players.map((p) => p.power)).toEqual([P, P]);
    // B는 비싼 카드뿐이라 낼 수 없음
    expect(() => playRound(s, [s.players[0].hand[0].iid, s.players[1].hand[0].iid])).toThrow(/힘이 모자라요/);
    const n = playRound(s, [s.players[0].hand[0].iid, null]);
    expect(n.players[0].power).toBe(P - 1 + G);
    expect(n.players[1].power).toBe(P + G);
    expect(n.players[0].hand.length).toBe(3);
    expect(n.players[0].line.length).toBe(1);
    expect(n.players[1].hand.length).toBe(3);
    expect(n.players[1].deck.length).toBe(s.players[1].deck.length);
    // 빈 필드는 그대로 맞는다
    expect(n.history[0].lifeLost).toEqual([0, s.players[0].hand[0].card.attack]);
    expect(n.players[1].life).toBe(DUEL_RULES.life - s.players[0].hand[0].card.attack);
    expect(() => playRound(n, ['nope', null])).toThrow();
  });

  it('힘은 최대치를 넘지 않고, 둘 다 빈손이면 아무 일도 없다', () => {
    let s = createDuel(DUEL_RULES, { name: 'a', deck: A }, { name: 'b', deck: B }, 5);
    for (let i = 0; i < 8; i++) s = playRound(s, [null, null]);
    expect(s.players.map((p) => p.power)).toEqual([DUEL_RULES.maxPower, DUEL_RULES.maxPower]);
    expect(s.players.map((p) => p.life)).toEqual([DUEL_RULES.life, DUEL_RULES.life]);
  });

  it('센 카드만 넣은 덱이 섞은 덱을 늘 이기지는 않는다', () => {
    const strong = [...A, ...B].filter((c) => c.cost >= 5);
    const strongDeck = Array.from({ length: 20 }, (_, i) => strong[i % strong.length]);
    let wins = 0;
    for (let seed = 1; seed <= 100; seed++) if (auto(createDuel(DUEL_RULES, { name: 's', deck: strongDeck }, { name: 'm', deck: B }, seed)).winner === 0) wins++;
    expect(wins).toBeLessThan(70);
  });

  it('대결은 늘 끝나고 승패가 생명력과 맞는다', () => {
    for (let seed = 1; seed < 60; seed++) {
      const s = auto(createDuel(DUEL_RULES, { name: 'a', deck: A }, { name: 'b', deck: B }, seed));
      const [l0, l1] = s.players.map((p) => p.life);
      if (s.winner === 0) expect(l0 > l1 || l1 === 0).toBe(true);
      if (s.winner === 1) expect(l1 > l0 || l0 === 0).toBe(true);
      expect(s.round).toBeLessThanOrEqual(DUEL_RULES.maxRounds + 1);
    }
  });
});
