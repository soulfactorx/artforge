import { describe, expect, it } from 'vitest';
import { aiPlayTurn } from '../src/engine/ai';
import { validateDeck } from '../src/engine/deck';
import { createGame, effectiveCost, units } from '../src/engine/game';
import { BUILTIN_PRESETS } from '../src/data/presets';
import { SAMPLE_DECKS } from '../src/data/sampleDecks';
import { SAMPLE_CARDS, SAMPLE_LEADERS } from '../src/data/samples';
import type { Card } from '../src/engine/types';
import { CUSTOM_RULES } from './customRules';

const byId = new Map(SAMPLE_CARDS.map((c) => [c.id, c]));
const cardsOf = (ids: string[]) => ids.map((id) => byId.get(id)!) as Card[];
const leaderOf = (id: string) => SAMPLE_LEADERS.find((l) => l.id === id)!;
const presetOf = (id?: string) => BUILTIN_PRESETS.find((p) => p.id === id)!;

describe('샘플 덱', () => {
  it('샘플 카드는 100장 이상, id가 겹치지 않는다', () => {
    expect(SAMPLE_CARDS.length).toBeGreaterThanOrEqual(100);
    expect(new Set(SAMPLE_CARDS.map((c) => c.id)).size).toBe(SAMPLE_CARDS.length);
  });

  it('모든 샘플 덱은 추천 프리셋 규칙을 통과한다', () => {
    expect(SAMPLE_DECKS.length).toBeGreaterThanOrEqual(9);
    for (const d of SAMPLE_DECKS) {
      const rules = presetOf(d.presetId).rules;
      const rep = validateDeck(cardsOf(d.cardIds), leaderOf(d.leaderId), d.secondary, rules);
      expect(rep.errors, `${d.name}`).toEqual([]);
    }
  });
});

describe('프리셋과 변이 규칙', () => {
  it('프리셋은 대전 틀이 다른 것만 두고 id가 겹치지 않는다', () => {
    expect(BUILTIN_PRESETS.map((p) => p.id)).toEqual(['core', 'standard', 'evolveDuel', 'tributeDuel', 'landDuel', 'boardgameNight', 'multDuel']);
    expect(new Set(BUILTIN_PRESETS.map((p) => p.id)).size).toBe(BUILTIN_PRESETS.length);
  });

  it('마법 학교는 마법 코스트 −1(최소 1), 몬스터 파크는 +1', () => {
    const d = SAMPLE_DECKS[0];
    const deck = cardsOf(d.cardIds);
    const spell2 = SAMPLE_CARDS.find((c) => c.category === 'spell' && c.cost === 2)!;
    const spell1 = SAMPLE_CARDS.find((c) => c.category === 'spell' && c.cost === 1)!;
    const school = createGame(CUSTOM_RULES.magicSchool, { name: 'A', leader: leaderOf(d.leaderId), deck }, { name: 'B', leader: leaderOf(d.leaderId), deck }, 1);
    expect(effectiveCost(school, spell2)).toBe(1);
    expect(effectiveCost(school, spell1)).toBe(1);
    const park = createGame(CUSTOM_RULES.monsterPark, { name: 'A', leader: leaderOf(d.leaderId), deck }, { name: 'B', leader: leaderOf(d.leaderId), deck }, 1);
    expect(effectiveCost(park, spell2)).toBe(3);
  });

  it('모든 프리셋(과 변이 규칙을 켠 규칙)에서 샘플 덱끼리 AI 대전이 끝까지 진행된다', () => {
    let maxUnitHp = 0;
    const all = [
      // 코어(아트포지 기본)는 전용 카드·스타터 덱으로 coreGame.test.ts에서 확인
      ...BUILTIN_PRESETS.filter((p) => !p.rules.core),
      { id: 'chaos', name: '혼돈의 아레나', rules: CUSTOM_RULES.chaos },
      { id: 'smallGiants', name: '작은 거인들', rules: CUSTOM_RULES.smallGiants },
    ];
    for (const [pi, preset] of all.entries()) {
      const fits = SAMPLE_DECKS.filter((d) => validateDeck(cardsOf(d.cardIds), leaderOf(d.leaderId), d.secondary, preset.rules).ok);
      expect(fits.length, `${preset.name}에 맞는 샘플 덱`).toBeGreaterThan(0);
      for (let g = 0; g < 6; g++) {
        const a = fits[g % fits.length];
        const b = fits[(g * 3 + 1) % fits.length];
        let s = createGame(
          preset.rules,
          { name: 'A', leader: leaderOf(a.leaderId), deck: cardsOf(a.cardIds), isAI: true },
          { name: 'B', leader: leaderOf(b.leaderId), deck: cardsOf(b.cardIds), isAI: true },
          pi * 100 + g + 1,
        );
        for (let t = 0; t < 300 && s.winner === null; t++) {
          s = aiPlayTurn(s);
          if (preset.id === 'smallGiants') for (const p of s.players) for (const u of units(p)) maxUnitHp = Math.max(maxUnitHp, u.health);
        }
        expect(s.winner, `${preset.name} ${a.name} vs ${b.name}`).not.toBeNull();
        if (preset.id === 'chaos' && s.turn > 7) expect(s.mutators.length).toBeGreaterThan(0);
      }
    }
    expect(maxUnitHp).toBeLessThanOrEqual(5);
  }, 120_000);
});
