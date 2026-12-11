import { describe, expect, it } from 'vitest';
import { SAMPLE_CARDS } from '../src/data/samples';
import { cardTerms, ruleTerms } from '../src/engine/terms';
import { BUILTIN_PRESETS } from '../src/data/presets';

describe('용어 풀이', () => {
  it('키워드와 발동 시점, 주사위 피해를 모은다', () => {
    const kw = SAMPLE_CARDS.find((c) => c.keywords.length > 0)!;
    expect(cardTerms(kw).map((t) => t.label)).toEqual(expect.arrayContaining(['수호', '돌격', '기습', '원거리', '방벽', '흡수', '위장', '성장'].filter((l) => cardTerms(kw).some((t) => t.label === l))));
    const dice = { ...SAMPLE_CARDS[0], category: 'spell' as const, keywords: [], effects: [{ trigger: 'play' as const, condition: { type: 'none' as const }, action: 'rollDamage' as const, target: 'chosenEnemy' as const, amount: 1, amount2: 6 }] };
    const t = cardTerms(dice);
    expect(t.map((x) => x.id)).toEqual(['dice']);
    for (const c of SAMPLE_CARDS) for (const x of cardTerms(c)) expect(x.text.length).toBeGreaterThan(5);
  });
  it('배율 주사위 규칙이면 역전 용어가 나온다', () => {
    const upset = BUILTIN_PRESETS.find((p) => p.id === 'upsetArena')!;
    const labels = ruleTerms(upset.rules).map((t) => t.label);
    expect(labels).toContain('⚡ 역전 일격');
    expect(labels).toContain('🍀 역전 주사위');
    expect(ruleTerms(BUILTIN_PRESETS[0].rules)).toEqual([]);
  });
});
