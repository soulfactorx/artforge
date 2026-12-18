import { describe, expect, it } from 'vitest';
import { lineCount, pickLine, toneOf, type Situation } from '../src/game/lines';
import { SKILL_IDS } from '../src/game/skills';

const SITS: Situation[] = ['start', 'attack', 'kill', 'blocked', 'hurt', 'bigHurt', 'pinch', 'guard', 'guardSelf', 'counter', 'focus', 'healed', 'awaken', 'ko', 'allyDown', 'revive', 'swapIn', 'bound', 'skill', 'victory', 'defeat'];

describe('전투 대사', () => {
  it('말투는 캐릭터마다 고정되고 여러 가지가 나와요', () => {
    const tones = new Set(Array.from({ length: 60 }, (_, i) => toneOf({ id: `h${i}`, role: (['striker', 'guardian', 'tactician'] as const)[i % 3] })));
    expect(tones.size).toBe(4);
    expect(toneOf({ id: 'x', role: 'striker' })).toBe(toneOf({ id: 'x', role: 'striker' }));
  });
  it('모든 상황에서 빈칸 없는 대사가 나와요', () => {
    expect(lineCount()).toBeGreaterThan(300);
    for (let i = 0; i < 40; i++) {
      const h = { id: `h${i}`, role: (['striker', 'guardian', 'tactician'] as const)[i % 3] };
      for (const s of SITS) {
        const skill = SKILL_IDS[i % SKILL_IDS.length];
        const a = pickLine(h, s, `r${i}`, {}, skill);
        const b = pickLine(h, s, `r${i}`, { t: '곰', a: '여우', s: '연타' }, skill);
        expect(a.length).toBeGreaterThan(0);
        expect(a).not.toMatch(/\{[tas]\}/);
        expect(b).not.toMatch(/\{[tas]\}/);
        expect(pickLine(h, s, `r${i}`, {}, skill)).toBe(a);
      }
    }
  });
});
