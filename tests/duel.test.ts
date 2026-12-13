import { describe, expect, it } from 'vitest';
import { SQUAD_CHAR_DECKS } from '../src/data/squadSamples';
import { clash, createDuel, DUEL_RULES, duelAiPick, playRound, validateDuelDeck, type DuelState } from '../src/engine/duel';
import type { Card } from '../src/engine/types';

const A = SQUAD_CHAR_DECKS[0].cards;
const B = SQUAD_CHAR_DECKS[1].cards;
const mk = (attack: number, health: number): Card => ({ ...A[0], attack, health });
const auto = (s: DuelState) => { while (s.winner === null) s = playRound(s, [duelAiPick(s, 0), duelAiPick(s, 1)]); return s; };

describe('한 장 대결(실험)', () => {
  it('맞대결: 한쪽만 살아남으면 그 공격력만큼 피해', () => {
    expect(clash(mk(3, 4), mk(2, 3))).toEqual({ left: [2, 0], winner: 0, damage: 3 });
    expect(clash(mk(1, 2), mk(4, 3))).toEqual({ left: [-2, 2], winner: 1, damage: 4 });
    expect(clash(mk(3, 3), mk(3, 3)).winner).toBeNull(); // 둘 다 쓰러짐
    expect(clash(mk(1, 4), mk(1, 4)).winner).toBeNull(); // 둘 다 버팀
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
    expect(s.players.map((p) => p.power)).toEqual([2, 2]);
    // B는 비싼 카드뿐이라 낼 수 없음
    expect(() => playRound(s, [s.players[0].hand[0].iid, s.players[1].hand[0].iid])).toThrow(/힘이 모자라요/);
    const n = playRound(s, [s.players[0].hand[0].iid, null]);
    expect(n.players[0].power).toBe(2); // 2 - 2 + 2
    expect(n.players[1].power).toBe(4); // 2 + 2
    expect(n.players[0].hand.length).toBe(3);
    expect(n.players[0].discard.length).toBe(1);
    expect(n.players[1].hand.length).toBe(3);
    expect(n.players[1].deck.length).toBe(s.players[1].deck.length);
    // 빈손은 그대로 맞는다
    expect(n.history[0].winner).toBe(0);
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
    for (let seed = 1; seed <= 100; seed++) if (auto(createDuel(DUEL_RULES, { name: 's', deck: strongDeck }, { name: 'm', deck: A }, seed)).winner === 0) wins++;
    expect(wins).toBeLessThan(80);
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
