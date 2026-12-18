import { describe, expect, it } from 'vitest';
import { allocate, BUDGET, statsOf, validAlloc } from '../src/game/hero';
import { SAMPLE_HEROES } from '../src/game/samples';
import { SKILL_IDS } from '../src/game/skills';

describe('같은 예산 규칙', () => {
  it('어떤 가중치든 9포인트를 규칙대로 나눈다', () => {
    for (let i = 0; i < 500; i++) {
      const a = allocate({ hp: Math.random() * 3, pow: Math.random() * 3, spd: Math.random() * 3 });
      expect(validAlloc(a)).toBe(true);
      expect(a.hp + a.pow + a.spd).toBe(BUDGET);
    }
  });
  it('극단적인 가중치도 상한을 지킨다', () => {
    const p = statsOf(allocate({ hp: 0, pow: 10, spd: 0 }));
    expect(p.pow).toBeLessThanOrEqual(6);
    const s = statsOf(allocate({ hp: 0, pow: 0, spd: 10 }));
    expect(s.spd).toBe(5);
  });
  it('샘플 캐릭터는 모두 유효하고 필살기 12종을 두 번씩 쓴다', () => {
    expect(SAMPLE_HEROES).toHaveLength(24);
    for (const h of SAMPLE_HEROES) expect(validAlloc(h.alloc, BUDGET - (h.trait?.cost ?? 0))).toBe(true);
    for (const id of SKILL_IDS) expect(SAMPLE_HEROES.filter((h) => h.skill === id)).toHaveLength(2);
  });
  it('샘플 캐릭터 스탯 표', () => {
    const rows = SAMPLE_HEROES.map((h) => `${h.name} ${h.role} HP${h.hp} POW${h.pow} SPD${h.spd}`);
    expect(rows.length).toBe(24);
    console.log(rows.join('\n'));
  });
});
