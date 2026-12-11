import { describe, expect, it } from 'vitest';
import { chance, distribution, expectation, parseDice, photoDie, roll, formatDice, sanitizeDie } from '../src/engine/dice';
import { averageMult, checkModules, comebackMult, defaultModule, sanitizeModules, luckIndex, isRankedOk, scaledPower, MULT_TABLES } from '../src/engine/modules';
import { emptyTotals, report, simulateOne } from '../src/engine/sim';
import { BUILTIN_PRESETS, STANDARD_RULES } from '../src/data/presets';
import { SAMPLE_CARDS, SAMPLE_LEADERS } from '../src/data/samples';
import { createGame, applyAction, type GameState } from '../src/engine/game';
import { aiPlayTurn } from '../src/engine/ai';
import { autoComplete } from '../src/engine/deck';
import { effectBaseValue } from '../src/engine/budget';
import { designCard, setDesignProfile } from '../src/engine/designer';
import { checkBudget } from '../src/engine/budget';
import { effectOrNull } from '../src/ai/playerPack';
import { Rng } from '../src/engine/rng';
import type { Rules } from '../src/engine/types';
import { CUSTOM_RULES } from './customRules';

const preset = (id: string) => BUILTIN_PRESETS.find((p) => p.id === id)?.rules ?? CUSTOM_RULES[id as keyof typeof CUSTOM_RULES];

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
    // 주사위 효과는 실험실 카드 체계에서만 만들어집니다
    setDesignProfile('lab');
    for (const [category, seed] of [['spell', 3], ['character', 6], ['beast', 9]] as const) {
      for (let cost = 1; cost <= 8; cost++) {
        const c = designCard({ seed, category, element: 'fire', presence: cost / 10, aggression: 0.9, uniqueness: 0.9, keywordHints: [], count: 1, tags: [], name: 'x', flavor: '', dice: true }, { cost, rarity: 'epic' });
        expect(checkBudget(c).ok).toBe(true);
        if (category === 'spell' && cost >= 2) expect(c.effects.some((e) => e.action === 'rollDamage')).toBe(true);
      }
    }
    setDesignProfile('core');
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
  }, 60000);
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

describe('동시 굴림 배율', () => {
  it('공격력 × 배율, 반올림, 최소 1, 배율 0이면 0', () => {
    expect(scaledPower(3, 0.5)).toBe(2);
    expect(scaledPower(1, 0.5)).toBe(1);
    expect(scaledPower(4, 1.5)).toBe(6);
    expect(scaledPower(2, 0)).toBe(0);
    expect(scaledPower(0, 2)).toBe(0);
  });
  it('완만·극적·원값의 평균 배율은 1, 벗어나면 경고', () => {
    expect(averageMult(defaultModule('mult-dice'))).toBeCloseTo(1);
    expect(averageMult({ ...defaultModule('mult-dice'), mode: 'dramatic', table: MULT_TABLES.dramatic })).toBeCloseTo(1);
    expect(averageMult({ ...defaultModule('mult-dice'), mode: 'raw' })).toBeCloseTo(1);
    const hot = { ...defaultModule('mult-dice'), mode: 'custom' as const, table: [{ min: 1, max: 6, effect: { kind: 'mult' as const, value: 2 } }] };
    expect(checkModules({ ...STANDARD_RULES, modules: [hot] }).warnings.join()).toContain('×2.00');
    expect(checkModules({ ...STANDARD_RULES, modules: [defaultModule('mult-dice'), defaultModule('combat-dice')] }).errors.length).toBe(1);
  });
  it('역전 보정: 열세인 쪽만, Δ에 따라 높은 눈 배율이 커진다', () => {
    expect(comebackMult(1.5, 6, 6, 0, 'normal')).toBe(1.5);
    expect(comebackMult(1.5, 6, 6, 2, 'normal')).toBe(2.5);
    expect(comebackMult(1.5, 5, 6, 2, 'normal')).toBe(1.5);
    expect(comebackMult(1.5, 6, 6, 3, 'normal')).toBe(3);
    expect(comebackMult(1.5, 5, 6, 3, 'normal')).toBe(2);
    expect(comebackMult(1.5, 5, 6, 2, 'strong')).toBe(2);
    expect(comebackMult(1.5, 6, 6, 5, 'off')).toBe(1.5);
  });
  it('대전에서 배율이 적용되고, 원값 모드는 유닛 체력 ×3.5, 강함에서는 역전 일격이 나온다', () => {
    const t = emptyTotals();
    simulateOne(preset('multDuel'), SAMPLE_CARDS, SAMPLE_LEADERS, 4, t);
    expect(t.rolls).toBeGreaterThan(0);
    const raw: Rules = { ...STANDARD_RULES, modules: [{ ...defaultModule('mult-dice'), mode: 'raw' }] };
    const la = SAMPLE_LEADERS[0];
    const lb = SAMPLE_LEADERS[2];
    let s = createGame(raw, { name: 'A', leader: la, deck: autoComplete([], SAMPLE_CARDS, la, null, raw, 1), isAI: true }, { name: 'B', leader: lb, deck: autoComplete([], SAMPLE_CARDS, lb, null, raw, 2), isAI: true }, 9);
    for (let i = 0; i < 8; i++) s = aiPlayTurn(s);
    const us = s.players.flatMap((p) => [...p.front, ...p.back]).filter((u) => u && !u.card.id.startsWith('token'));
    expect(us.some((u) => u!.maxHealth >= Math.round(u!.card.health * 3.5))).toBe(true);
    let upsets = 0;
    let logs = 0;
    for (let seed = 1; seed <= 40 && !upsets; seed++) {
      const rules = preset('upsetArena');
      const a = SAMPLE_LEADERS[seed % 6];
      const b = SAMPLE_LEADERS[(seed + 3) % 6];
      let g = createGame(rules, { name: 'A', leader: a, deck: autoComplete([], SAMPLE_CARDS, a, b.element, rules, seed), isAI: true }, { name: 'B', leader: b, deck: autoComplete([], SAMPLE_CARDS, b, a.element, rules, seed + 9), isAI: true }, seed);
      const all: string[] = [];
      for (let i = 0; i < 60 && g.winner === null; i++) {
        const before = g.log.length;
        g = aiPlayTurn(g);
        all.push(...g.log.slice(Math.max(0, before - (g.log.length >= 200 ? 50 : 0))));
      }
      logs += all.filter((l) => l.startsWith('배율:')).length;
      upsets += all.filter((l) => l.startsWith('⚡ 역전 일격')).length;
    }
    expect(logs).toBeGreaterThan(0);
    expect(upsets).toBeGreaterThan(0);
  }, 60000);
});
