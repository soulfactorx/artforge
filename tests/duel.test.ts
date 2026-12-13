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

  it('한 턴에 서로 한 장씩 쓰고 한 장씩 뽑는다', () => {
    const s = createDuel(DUEL_RULES, { name: 'a', deck: A }, { name: 'b', deck: B }, 3);
    const n = playRound(s, [s.players[0].hand[0].iid, s.players[1].hand[1].iid]);
    for (const p of n.players) {
      expect(p.hand.length).toBe(3);
      expect(p.discard.length).toBe(1);
    }
    expect(n.round).toBe(2);
    expect(n.history.length).toBe(1);
    expect(() => playRound(n, ['nope', n.players[1].hand[0].iid])).toThrow();
  });

  it('대결은 늘 끝나고 승패가 생명력과 맞는다', () => {
    for (let seed = 1; seed < 60; seed++) {
      const s = auto(createDuel(DUEL_RULES, { name: 'a', deck: A }, { name: 'b', deck: B }, seed));
      const [l0, l1] = s.players.map((p) => p.life);
      if (s.winner === 0) expect(l0 > l1 || l1 === 0).toBe(true);
      if (s.winner === 1) expect(l1 > l0 || l0 === 0).toBe(true);
      expect(s.round).toBeLessThanOrEqual(DUEL_RULES.deckSize + 1);
    }
  });
});
