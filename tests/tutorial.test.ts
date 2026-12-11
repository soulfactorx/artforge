import { describe, expect, it } from 'vitest';
import { TUTORIALS, tutorialGame } from '../src/data/tutorials';
import { aiNextAction } from '../src/engine/ai';
import { actor, applyAction } from '../src/engine/game';

describe('튜토리얼', () => {
  for (const t of TUTORIALS) {
    it(`${t.n}. ${t.title}: 내가 선공이고, 추천 수대로 두면 이긴다`, () => {
      let s = tutorialGame(t);
      expect(s.current).toBe(0);
      expect(s.players[0].deck.length + s.players[0].hand.length).toBeGreaterThanOrEqual(19);
      expect(s.players[1].hp).toBe(t.foeHp);
      expect(s.tutorial).toBe(t.n);
      expect(s.rules.turnSeconds).toBe(0);
      if (t.ace) expect([...s.players[0].hand, ...s.players[0].deck.slice(0, 5)].some((h) => h.ace)).toBe(true);
      let steps = 0;
      while (s.winner === null && steps++ < 2000) {
        const who = actor(s);
        s = applyAction(s, aiNextAction(s, who === 1 ? t.profile : undefined));
      }
      expect(s.winner).toBe(0);
      console.log(t.n, 'turns', s.turn, 'myHp', s.players[0].hp);
    });
  }
});
