import { describe, expect, it } from 'vitest';
import { aiPlayTurn } from '../src/engine/ai';
import { legalActions } from '../src/engine/aiBrain';
import { autoComplete } from '../src/engine/deck';
import { actor, applyAction, autoTributes, blockers, canEvolve, createGame, findUnit, units, type GameState } from '../src/engine/game';
import { BUILTIN_PRESETS, STANDARD_RULES } from '../src/data/presets';
import { SAMPLE_CARDS, SAMPLE_LEADERS } from '../src/data/samples';
import type { GameStyle, Rules } from '../src/engine/types';

const preset = (style: GameStyle): Rules => (style === 'growth' ? STANDARD_RULES : BUILTIN_PRESETS.find((p) => p.rules.style === style)!.rules);

function newGame(style: GameStyle, seed: number): GameState {
  const rules = preset(style);
  const la = SAMPLE_LEADERS[seed % 6];
  const lb = SAMPLE_LEADERS[(seed + 2) % 6];
  const da = autoComplete([], SAMPLE_CARDS, la, lb.element, rules, seed);
  const db = autoComplete([], SAMPLE_CARDS, lb, la.element, rules, seed + 40);
  return createGame(rules, { name: 'A', leader: la, deck: da, isAI: true }, { name: 'B', leader: lb, deck: db, isAI: true }, seed);
}

function playOut(s: GameState) {
  let turns = 0;
  while (s.winner === null && turns < 120) {
    s = aiPlayTurn(s);
    turns++;
  }
  return { s, turns };
}

describe('대전 방식', () => {
  for (const style of ['growth', 'evolve', 'tribute', 'land'] as GameStyle[]) {
    it(`${style}: AI끼리 끝까지 둔다`, () => {
      let done = 0;
      for (let seed = 1; seed <= 4; seed++) {
        const { s } = playOut(newGame(style, seed));
        if (s.winner !== null) done++;
      }
      expect(done).toBeGreaterThanOrEqual(3);
    }, 60000);
  }

  it('진화형: 정해진 턴부터 한 턴에 한 번, +2/+2', () => {
    let s = newGame('evolve', 3);
    const first = s.current;
    expect(s.players[first].evo).toBe(2);
    expect(s.players[first === 0 ? 1 : 0].evo).toBe(3);
    // 진화 가능한 시점까지 진행
    let guard = 0;
    while (s.winner === null && !units(s.players[s.current]).some((u) => canEvolve(s, u)) && guard++ < 40) s = aiPlayTurn(s);
    const u = units(s.players[s.current]).find((x) => canEvolve(s, x));
    if (!u) return; // 유닛이 없으면 생략
    expect(s.turn).toBeGreaterThanOrEqual(8);
    const n = applyAction(s, { type: 'evolve', uid: u.uid });
    const e = findUnit(n, u.uid)!.unit;
    expect(e.attack).toBe(u.attack + 2);
    expect(e.evolved).toBe(true);
    const other = units(n.players[n.current]).find((x) => !x.evolved);
    if (other) expect(canEvolve(n, other)).toBe(false);
  });

  it('제물 소환형: 한 턴 한 번 소환, 고코스트는 제물, 함정 발동', () => {
    const s = newGame('tribute', 5);
    const p = s.players[s.current];
    expect(p.ether).toBe(99);
    expect(s.players[0].hand.some((h) => h.card.name === '여명석') || s.players[1].hand.some((h) => h.card.name === '여명석')).toBe(false);
    const hc = p.hand.find((h) => (h.card.category === 'character' || h.card.category === 'beast') && h.card.cost <= 4);
    if (hc) {
      const n = applyAction(s, { type: 'play', iid: hc.iid });
      const again = n.players[n.current].hand.find((h) => (h.card.category === 'character' || h.card.category === 'beast') && h.card.cost <= 4);
      if (again) expect(() => applyAction(n, { type: 'play', iid: again.iid })).toThrow();
    }
    const big = { ...SAMPLE_CARDS.find((c) => (c.category === 'character' || c.category === 'beast') && c.cost >= 7)! };
    expect(autoTributes(s, big)).toBeNull(); // 보드가 비어 있으면 못 부름
  });

  it('대지 자원형: 대지로 에테르가 늘고, 공격하면 막는 쪽이 고른다', () => {
    let s = newGame('land', 7);
    expect(s.players[0].hand.filter((h) => h.card.land).length).toBeGreaterThanOrEqual(2);
    const land = s.players[s.current].hand.find((h) => h.card.land)!;
    const before = s.players[s.current].maxEther;
    s = applyAction(s, { type: 'play', iid: land.iid });
    expect(s.players[s.current].maxEther).toBe(before + 1);
    const land2 = s.players[s.current].hand.find((h) => h.card.land);
    if (land2) expect(() => applyAction(s, { type: 'play', iid: land2.iid })).toThrow();
    // 막기 상황이 나올 때까지 AI끼리 진행
    let saw = false;
    for (let i = 0; i < 400 && s.winner === null && !saw; i++) {
      const a = legalActions(s);
      const next = applyAction(s, a.find((x) => x.type === 'attack') ?? a.find((x) => x.type === 'play') ?? a[a.length - 1]);
      if (next.pending) {
        saw = true;
        expect(actor(next)).toBe(next.pending.defender);
        expect(blockers(next).length).toBeGreaterThan(0);
        expect(() => applyAction(next, { type: 'endTurn' })).toThrow();
        const r = applyAction(next, { type: 'block', uid: blockers(next)[0].uid });
        expect(r.pending).toBeFalsy();
      }
      s = next;
    }
    expect(saw).toBe(true);
  });
});
