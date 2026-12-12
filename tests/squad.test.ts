import { describe, expect, it } from 'vitest';
import { SQUAD_DECKS } from '../src/data/squadSamples';
import { applySquad, characters, createSquadGame, squadAiTurn, squadAttackTargets, squadUnits, SQUAD_RULES, validateSquadDeck, type SquadState } from '../src/engine/squad';
import { simulateSquad } from '../src/engine/squadSim';

const setup = (i: number, name: string) => ({ name, deck: SQUAD_DECKS[i].cards, isAI: true });
const play = (s: SquadState, n: number) => { for (let i = 0; i < n && s.winner === null; i++) s = squadAiTurn(s); return s; };

describe('진형 대전(실험)', () => {
  it('샘플 덱은 모두 조건을 지킨다', () => {
    for (const d of SQUAD_DECKS) expect(validateSquadDeck(d.cards)).toEqual([]);
  });

  it('빈 전장에서 시작하고 시작 손패에 캐릭터 2장', () => {
    for (let seed = 1; seed < 30; seed++) {
      const s = createSquadGame(SQUAD_RULES, setup(0, 'A'), setup(1, 'B'), seed);
      for (const p of s.players) {
        expect(squadUnits(p).length).toBe(0);
        expect(p.hand.filter((h) => h.card.category === 'character').length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('근접은 상대 전열만, 원거리는 중열(비면 전열), 마법은 어디든', () => {
    let checked = 0;
    for (let seed = 1; seed < 40 && checked < 30; seed++) {
      let s = createSquadGame(SQUAD_RULES, setup(seed % 3, 'A'), setup((seed + 1) % 3, 'B'), seed);
      for (let t = 0; t < 14 && s.winner === null; t++) {
        s = squadAiTurn(s);
        const me = s.players[s.current];
        const foe = s.players[1 - s.current];
        const rowOf = (uid: string) => foe.rows.findIndex((r) => r.some((u) => u?.uid === uid));
        for (const u of squadUnits(me)) {
          for (const t of squadAttackTargets(s, u)) {
            const r = rowOf(t.uid);
            if (u.stance === 'melee') expect(r).toBe(0);
            if (u.stance === 'ranged') expect(r === 1 || (r === 0 && !foe.rows[1].some((x) => x))).toBe(true);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('첫 캐릭터를 낸 뒤 캐릭터가 모두 쓰러지면 패배', () => {
    for (let seed = 1; seed < 30; seed++) {
      const s = play(createSquadGame(SQUAD_RULES, setup(0, 'A'), setup(2, 'B'), seed), 80);
      expect(s.winner).not.toBeNull();
      if (s.winner === 0 || s.winner === 1) {
        const loser = s.players[1 - s.winner];
        expect(characters(loser).length === 0 || !loser.fielded).toBe(true);
      }
    }
  });

  it('캐릭터를 끝까지 안 내면 기한에 패배', () => {
    let s = createSquadGame(SQUAD_RULES, setup(0, 'A'), setup(1, 'B'), 3);
    const lazy = s.current;
    for (let i = 0; i < 12 && s.winner === null; i++) s = s.current === lazy ? applySquad(s, { type: 'endTurn' }) : squadAiTurn(s);
    expect(s.winner).toBe(1 - lazy);
    expect(s.players[lazy].turns).toBe(SQUAD_RULES.fieldDeadline);
  });

  it('낼 수 있는 캐릭터를 들고 턴을 넘기면 지침', () => {
    let s = createSquadGame(SQUAD_RULES, setup(0, 'A'), setup(1, 'B'), 11);
    const who = s.current;
    s = applySquad(s, { type: 'endTurn' });
    s = squadAiTurn(s);
    s = applySquad(s, { type: 'endTurn' });
    const held = s.players[who].hand.filter((h) => h.card.category === 'character' && h.card.cost <= s.players[who].maxEther);
    expect(held.length).toBeGreaterThan(0);
    expect(held.every((h) => (h.wear ?? 0) >= 1)).toBe(true);
  });

  it('AI끼리 샘플 덱 시뮬레이션: 판 길이와 선공 승률', () => {
    const r = simulateSquad(SQUAD_RULES, 12);
    console.log(`진형 대전 ${r.games}판: 평균 ${r.avgTurnsEach.toFixed(1)}턴(각자), 선공 ${(r.firstWinRate * 100).toFixed(0)}%, 무승부 ${(r.drawRate * 100).toFixed(0)}%`);
    expect(r.unfinished).toBe(0);
    expect(r.avgTurnsEach).toBeGreaterThan(4);
    expect(r.avgTurnsEach).toBeLessThan(16);
    expect(r.firstWinRate).toBeGreaterThan(0.3);
    expect(r.firstWinRate).toBeLessThan(0.7);
  }, 120000);
});
