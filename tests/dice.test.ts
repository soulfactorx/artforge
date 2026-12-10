import { describe, expect, it } from 'vitest';
import { chance, distribution, expectation, parseDice, photoDie, roll, formatDice, sanitizeDie } from '../src/engine/dice';
import { checkModules, defaultModule, sanitizeModules, luckIndex, isRankedOk } from '../src/engine/modules';
import { emptyTotals, report, simulateOne } from '../src/engine/sim';
import { BUILTIN_PRESETS, STANDARD_RULES } from '../src/data/presets';
import { SAMPLE_CARDS, SAMPLE_LEADERS } from '../src/data/samples';
import { createGame, applyAction, type GameState } from '../src/engine/game';
import { aiPlayTurn } from '../src/engine/ai';
import { autoComplete } from '../src/engine/deck';
import { effectBaseValue } from '../src/engine/budget';
import { designCard } from '../src/engine/designer';
import { checkBudget } from '../src/engine/budget';
import { effectOrNull } from '../src/ai/playerPack';
import { Rng } from '../src/engine/rng';
import type { Rules } from '../src/engine/types';

const preset = (id: string) => BUILTIN_PRESETS.find((p) => p.id === id)!.rules;

describe('주사위', () => {
  it('표기를 읽고 분포·기대값을 정확히 계산', () => {
    expect(parseDice('2d6')).toEqual({ terms: [{ die: 6, count: 2 }], bonus: 0 });
    expect(parseDice('1d8+1d4')!.terms.length).toBe(2);
    expect(parseDice('1d6+2')!.bonus).toBe(2);
    expect(parseDice('1d7')).toBeNull();
    expect(parseDice('11d6')).toBeNull();
    const d = distribution(parseDice('2d6')!, { type: 'sum' });
    expect(d.get(7)).toBeCloseTo(6 / 36);
    expect(expectation(d)).toBeCloseTo(7);
    expect(expectation(distribution(parseDice('2d20')!, { type: 'high' }))).toBeCloseTo(13.825);
    expect(expectation(distribution(parseDice('2d20')!, { type: 'low' }))).toBeCloseTo(7.175);
    expect(chance(distribution(parseDice('3d6')!, { type: 'same' }), 3, 3)).toBeCloseTo(6 / 216);
    expect(expectation(distribution(parseDice('4d6')!, { type: 'count', min: 5 }))).toBeCloseTo(4 / 3);
    // 폭발은 표본 추정: 1d6 폭발의 기대값은 약 4.2
    expect(expectation(distribution(parseDice('1d6')!, { type: 'explode' }))).toBeGreaterThan(4);
  });
  it('같은 시드면 같은 굴림, 속성·사진 주사위는 기호를 센다', () => {
    const a = new Rng(5);
    const b = new Rng(5);
    expect(roll(parseDice('3d6')!, { type: 'sum' }, () => a.next()).value).toBe(roll(parseDice('3d6')!, { type: 'sum' }, () => b.next()).value);
    const fire = distribution(parseDice('1d[el-fire]')!, { type: 'symbol', symbol: 'sword' });
    expect(fire.get(1)).toBeCloseTo(0.5);
    const pd = photoDie('die_me', '내 주사위', SAMPLE_CARDS.slice(0, 6));
    expect(pd.faces.length).toBe(6);
    expect(pd.faces.every((f) => f.symbol && f.cardId)).toBe(true);
    expect(formatDice(parseDice('2d[die_me]')!, [pd])).toBe('2×내 주사위');
    expect(sanitizeDie({ id: 'die_x', name: '<b>', faces: [{ value: 1 }, { value: 99 }] })).toBeNull();
    expect(sanitizeDie({ id: 'el-fire', faces: [{ value: 1 }, { value: 2 }] })).toBeNull();
  });
  it('카드 주사위 효과 예산은 기대값 × 0.9', () => {
    const v = effectBaseValue({ trigger: 'play', condition: { type: 'none' }, action: 'rollDamage', target: 'chosenEnemy', amount: 1, amount2: 6 });
    expect(v).toBeCloseTo(3.5 * 0.9 * 1.5);
    for (const [category, seed] of [['spell', 3], ['character', 6], ['beast', 9]] as const) {
      for (let cost = 1; cost <= 8; cost++) {
        const c = designCard({ seed, category, element: 'fire', presence: cost / 10, aggression: 0.9, uniqueness: 0.9, keywordHints: [], count: 1, tags: [], name: 'x', flavor: '', dice: true }, { cost, rarity: 'epic' });
        expect(checkBudget(c).ok).toBe(true);
        if (category === 'spell' && cost >= 2) expect(c.effects.some((e) => e.action === 'rollDamage')).toBe(true);
      }
    }
  });
});

describe('룰 모듈', () => {
  it('충돌·대전 방식·필요 관계를 검사하고 대안을 제안', () => {
    const r: Rules = { ...STANDARD_RULES, style: 'land', modules: [defaultModule('combat-dice'), defaultModule('duel'), defaultModule('dice-ether')] };
    const c = checkModules(r);
    expect(c.errors.length).toBeGreaterThanOrEqual(2);
    expect(c.suggestions.some((x) => x.remove === 'duel')).toBe(true);
    expect(checkModules({ ...STANDARD_RULES, modules: [defaultModule('luck-token')] }).warnings.length).toBe(1);
    for (const p of BUILTIN_PRESETS) expect(checkModules(p.rules).errors).toEqual([]);
    expect(isRankedOk(STANDARD_RULES)).toBe(true);
    expect(isRankedOk(preset('diceArena'))).toBe(false);
    expect(luckIndex(preset('boardgameNight'))).toBeGreaterThan(luckIndex(preset('diceArena')));
  });
  it('파일에서 읽은 모듈은 검사해서 이상한 값은 버린다', () => {
    const m = sanitizeModules([{ id: 'combat-dice', dice: '1d6', read: { type: 'sum' }, table: [{ min: 6, max: 6, effect: { kind: 'damage', value: 99 } }, { min: 1, max: 1, effect: { kind: 'token', value: 1 } }] }, { id: 'hack' }, { id: 'combat-dice' }, { id: 'event-table', table: [{ min: 2, max: 2, effect: { kind: 'card', effect: { trigger: 'play', condition: { type: 'none' }, action: 'nuke', target: 'none', amount: 1 } } }] }], effectOrNull)!;
    expect(m.length).toBe(2);
    expect(m[0].table[0].effect).toEqual({ kind: 'damage', value: 5 });
    expect(m[0].table[1].effect).toBeNull();
    expect(m[1].table[0].effect).toBeNull();
  });
  it('주사위 모듈로 끝까지 대전이 진행되고 굴림이 기록된다', () => {
    for (const id of ['diceArena', 'boardgameNight', 'fateDuel', 'elementDice']) {
      const t = emptyTotals();
      for (let seed = 1; seed <= 3; seed++) simulateOne(preset(id), SAMPLE_CARDS, SAMPLE_LEADERS, seed, t);
      const r = report(t);
      expect(r.games).toBe(3);
      expect(r.rollsPerGame).toBeGreaterThan(0);
      expect(r.luck).toBeGreaterThanOrEqual(0);
      expect(r.luck).toBeLessThan(1);
    }
  });
  it('같은 시드면 주사위 대전도 똑같이 흘러간다(되돌리기·리플레이)', () => {
    const mk = (): GameState => {
      const rules = preset('diceArena');
      const la = SAMPLE_LEADERS[0];
      const lb = SAMPLE_LEADERS[3];
      return createGame(rules, { name: 'A', leader: la, deck: autoComplete([], SAMPLE_CARDS, la, null, rules, 1), isAI: true }, { name: 'B', leader: lb, deck: autoComplete([], SAMPLE_CARDS, lb, null, rules, 2), isAI: true }, 42);
    };
    let a = mk();
    let b = mk();
    for (let i = 0; i < 12; i++) {
      a = aiPlayTurn(a);
      b = aiPlayTurn(b);
    }
    expect(a.log).toEqual(b.log);
    expect(a.log.some((l) => l.includes('🎲'))).toBe(true);
    expect(a.players[0].luck).toBeLessThanOrEqual(2);
    void applyAction;
  });
});
