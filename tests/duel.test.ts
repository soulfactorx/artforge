import { describe, expect, it } from 'vitest';
import { SQUAD_CHAR_DECKS } from '../src/data/squadSamples';
import { createDuel, fight, DUEL_RULES, duelAiPick, playRound, validateDuelDeck, type DuelState } from '../src/engine/duel';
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
    let s = createDuel(DUEL_RULES, { name: 'a', deck: Array(12).fill(big) }, { name: 'b', deck: Array(12).fill(hit) }, 1);
    s = playRound(s, [s.players[0].hand[0].iid, s.players[1].hand[0].iid]);
    expect(s.players[0].line.map((u) => u.hp)).toEqual([7]); // 2 맞음, 남음
    expect(s.players[1].line.map((u) => u.hp)).toEqual([8]);
    s = playRound(s, [s.players[0].hand[0].iid, null]);
    expect(s.players[0].line.map((u) => u.hp)).toEqual([5, 9]); // 앞 카드는 계속 싸우고 새 카드는 뒤에서 대기
    expect(s.players[1].line.map((u) => u.hp)).toEqual([7]);
    for (let i = 0; i < 3; i++) s = playRound(s, [null, null]);
    expect(s.players[0].line.length).toBe(1); // 앞 카드가 쓰러지고 뒤 카드가 앞으로
    expect(s.players[0].line[0].hp).toBe(9);
    expect(s.players[0].discard.length).toBe(1);
  });

  it('줄이 꽉 차면 더 낼 수 없다', () => {
    const t = { ...A[0], cost: 0, attack: 0, health: 5 };
    let s = createDuel(DUEL_RULES, { name: 'a', deck: Array(12).fill(t) }, { name: 'b', deck: Array(12).fill(t) }, 1);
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
    const cheap = A.filter((c) => c.cost === 2);
    const pricey = A.filter((c) => c.cost >= 4);
    const deck = [...cheap, ...cheap, ...cheap, ...cheap, ...cheap].slice(0, 20);
    const s = createDuel(DUEL_RULES, { name: 'a', deck }, { name: 'b', deck: pricey.concat(pricey, pricey, pricey) }, 3);
    const P = DUEL_RULES.startPower, G = DUEL_RULES.powerPerTurn;
    expect(s.players.map((p) => p.power)).toEqual([P, P]);
    // B는 비싼 카드뿐이라 낼 수 없음
    expect(() => playRound(s, [s.players[0].hand[0].iid, s.players[1].hand[0].iid])).toThrow(/힘이 모자라요/);
    const n = playRound(s, [s.players[0].hand[0].iid, null]);
    expect(n.players[0].power).toBe(P - 2 + G);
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
