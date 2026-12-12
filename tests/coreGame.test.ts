import { describe, expect, it } from 'vitest';
import { CORE_SAMPLE_CARDS, STARTER_DECKS } from '../src/data/coreSamples';
import { CORE_RULES } from '../src/data/presets';
import { SAMPLE_LEADERS } from '../src/data/samples';
import { aiPlayTurn } from '../src/engine/ai';
import { legalActions } from '../src/engine/aiBrain';
import { applyAction, attackTargets, createGame, units, type GameState } from '../src/engine/game';
import { autoComplete } from '../src/engine/deck';

const map = new Map(CORE_SAMPLE_CARDS.map((c) => [c.id, c]));
const setup = (i: number, name: string) => {
  const d = STARTER_DECKS[i];
  return { name, leader: SAMPLE_LEADERS.find((l) => l.id === d.leaderId)!, deck: d.cardIds.map((id) => map.get(id)!), ace: d.aceId, isAI: true };
};

describe('설계 2.0 코어 대전', () => {
  it('한 줄 보드, 리더 스킬 없음, 에이스는 덱 위쪽 5장 안', () => {
    for (let seed = 1; seed < 40; seed++) {
      const s = createGame(CORE_RULES, setup(0, 'A'), setup(1, 'B'), seed);
      for (const p of s.players) {
        expect(p.back.length).toBe(0);
        expect(p.front.length).toBe(5);
        const all = [...p.hand, ...p.deck];
        const aceAt = all.findIndex((h) => h.ace);
        expect(aceAt).toBeGreaterThanOrEqual(0);
        expect(aceAt).toBeLessThan(p.hand.length + 5);
      }
      expect(legalActions(s).some((a) => a.type === 'skill')).toBe(false);
      expect(s.players[s.current].hand.length).toBe(3); // 선공은 첫 턴에 뽑지 않음
      expect(s.players[1 - s.current].hand.length).toBe(5 + 1); // 후공 5장 + 여명석
    }
  });

  it('멀리건은 첫 행동 전에 한 번만', () => {
    const s = createGame(CORE_RULES, setup(0, 'A'), setup(1, 'B'), 5);
    const p = s.players[s.current];
    const before = p.hand.length;
    const ids = p.hand.slice(0, 2).map((h) => h.iid);
    const s2 = applyAction(s, { type: 'mulligan', iids: ids });
    const p2 = s2.players[s.current];
    expect(p2.hand.length).toBe(before);
    expect(p2.hand.some((h) => ids.includes(h.iid))).toBe(false);
    expect(() => applyAction(s2, { type: 'mulligan', iids: [] })).toThrow();
    // 다른 행동을 먼저 하면 기회가 사라짐
    const s3 = applyAction(s, { type: 'endTurn' });
    expect(s3.players[s.current].mulligan).toBe(false);
  });

  it('수호가 없으면 보드에 유닛이 있어도 리더를 칠 수 있다', () => {
    let s: GameState = createGame(CORE_RULES, setup(0, 'A'), setup(1, 'B'), 9);
    for (let i = 0; i < 12 && s.winner === null; i++) {
      s = aiPlayTurn(s, 40);
      const me = s.players[s.current];
      const foe = s.players[1 - s.current];
      const guards = units(foe).some((u) => u.keywords.includes('guard'));
      for (const u of units(me)) {
        if (u.summonedTurn === s.turn) continue;
        const t = attackTargets(s, u);
        expect(t.some((x) => x.kind === 'leader')).toBe(!guards);
      }
    }
  });

  it('AI끼리 200판: 판 길이와 선후공 승률, 에이스 각성', () => {
    let turns = 0, firstWins = 0, decided = 0, awaken = 0, long = 0;
    const N = 200;
    for (let seed = 1; seed <= N; seed++) {
      const a = seed % 2 === 0 ? setup(0, 'A') : setup(1, 'A');
      const b = seed % 3 === 0 ? setup(0, 'B') : setup(1, 'B');
      let s = createGame(CORE_RULES, a, b, seed * 7);
      const first = s.current;
      let g = 0;
      while (s.winner === null && g++ < 80) s = aiPlayTurn(s, 40);
      turns += s.turn;
      if (s.turn > 24) long++;
      if (s.winner !== null && s.winner !== 'draw') {
        decided++;
        if (s.winner === first) firstWins++;
      }
      if (s.log.some((l) => l.includes('각성'))) awaken++;
    }
    const avg = turns / N / 2;
    console.log(`평균 ${avg.toFixed(1)}턴(각자), 선공 승률 ${(firstWins / decided * 100).toFixed(0)}%, 각성 ${awaken}/${N}판, 24턴 넘음 ${long}`);
    expect(decided).toBeGreaterThan(N * 0.95);
    expect(avg).toBeGreaterThan(5);
    expect(avg).toBeLessThan(14);
  }, 120000);

  it('자동 완성 덱도 레전드는 1장', () => {
    const d = autoComplete([], CORE_SAMPLE_CARDS, SAMPLE_LEADERS[0], null, CORE_RULES, 3);
    expect(d.length).toBe(20);
    expect(d.filter((c) => c.rarity === 'legendary').length).toBeLessThanOrEqual(1);
  });
});
