import { describe, expect, it } from 'vitest';
import { aiPlayTurn } from '../src/engine/ai';
import { checkBudget } from '../src/engine/budget';
import { autoComplete, validateDeck } from '../src/engine/deck';
import { designCard, type CardTraits } from '../src/engine/designer';
import { applyAction, attackTargets, canPlay, createGame, playTargets, units } from '../src/engine/game';
import { Rng } from '../src/engine/rng';
import { CATEGORIES, ELEMENTS, type Keyword } from '../src/engine/types';
import { BUILTIN_PRESETS, STANDARD_RULES } from '../src/data/presets';
import { SAMPLE_CARDS, SAMPLE_LEADERS } from '../src/data/samples';

describe('스탯 예산', () => {
  it('샘플 카드는 모두 예산 공식 ±0.5 안에 있다', () => {
    for (const c of SAMPLE_CARDS) {
      const r = checkBudget(c);
      expect(r.problems, `${c.name} ${JSON.stringify(r)}`).toEqual([]);
    }
  });

  it('설계 2.0: 코스트 3 수호 냥이는 예산 7 + 소환수 보너스 0.5, 수호 1.5 → 2/4', () => {
    const cat = SAMPLE_CARDS.find((c) => c.name === '낮잠 수호자 냥이')!;
    expect([cat.attack, cat.health]).toEqual([2, 4]);
    expect(checkBudget(cat).budget).toBe(7.5);
  });

  it('무작위 특성으로 만든 카드 2000장도 예산과 한도를 지킨다', () => {
    const rng = new Rng(42);
    const kws: Keyword[] = ['guard', 'charge', 'rush', 'ranged', 'barrier', 'lifesteal', 'stealth', 'growth'];
    for (let i = 0; i < 2000; i++) {
      const traits: CardTraits = {
        seed: Math.floor(rng.next() * 2 ** 31),
        category: rng.pick(CATEGORIES),
        element: rng.pick(ELEMENTS),
        presence: rng.next(),
        aggression: rng.next(),
        uniqueness: rng.next(),
        keywordHints: [rng.pick(kws), rng.pick(kws)],
        count: 1 + rng.int(3),
        tags: ['고양이', '집'],
        name: 't',
        flavor: '',
      };
      const card = designCard(traits);
      const r = checkBudget(card);
      expect(r.problems, `${JSON.stringify(card)} ${JSON.stringify(r)}`).toEqual([]);
      // 같은 특성이면 같은 결과
      const again = designCard(traits, {}, { id: card.id, createdAt: card.createdAt });
      expect(again).toEqual(card);
    }
  });
});

describe('덱', () => {
  it('자동 완성 덱은 규칙을 통과한다', () => {
    for (const [i, leader] of SAMPLE_LEADERS.entries()) {
      const second = SAMPLE_LEADERS[(i + 1) % 6].element;
      const deck = autoComplete([], SAMPLE_CARDS, leader, second, STANDARD_RULES, 7);
      const rep = validateDeck(deck, leader, second, STANDARD_RULES);
      expect(rep.errors, leader.name).toEqual([]);
    }
  });
});

describe('대전', () => {
  it('기습 유닛은 낸 턴에 리더가 아니라 유닛만 칠 수 있다', () => {
    const leader = SAMPLE_LEADERS[0];
    const deck = autoComplete([], SAMPLE_CARDS, leader, 'neutral', STANDARD_RULES, 1);
    let s = createGame(STANDARD_RULES, { name: 'A', leader, deck }, { name: 'B', leader, deck }, 5);
    const me = s.current;
    const foe = s.players[1 - me];
    const card = SAMPLE_CARDS.find((c) => c.name === '청양고추 꼬마')!; // 기습
    const blocker = SAMPLE_CARDS.find((c) => c.name === '골목 길고양이')!;
    s = structuredClone(s);
    s.players[me].hand.push({ iid: 'x1', card });
    s.players[me].ether = 5;
    foe.front[0] = null;
    s.players[1 - me].front[1] = {
      uid: 'b1', owner: (1 - me) as 0 | 1, card: blocker, attack: 2, health: 1, maxHealth: 1, keywords: [], barrier: false,
      frozenUntil: 0, summonedTurn: 0, attacksUsed: 0, movedTurn: -1, growthLeft: 0, tags: [],
    };
    s = applyAction(s, { type: 'play', iid: 'x1', slot: { row: 'front', index: 0 } });
    const u = units(s.players[me]).find((x) => x.card.name === '청양고추 꼬마')!;
    const targets = attackTargets(s, u);
    expect(targets.every((t) => t.kind === 'unit')).toBe(true);
    expect(targets.length).toBe(1);
  });

  it('장비는 캐릭터에게만 장착할 수 있다', () => {
    const leader = SAMPLE_LEADERS[0];
    const deck = autoComplete([], SAMPLE_CARDS, leader, 'neutral', STANDARD_RULES, 1);
    let s = createGame(STANDARD_RULES, { name: 'A', leader, deck }, { name: 'B', leader, deck }, 5);
    const me = s.current;
    const equip = SAMPLE_CARDS.find((c) => c.category === 'equipment')!;
    const beast = SAMPLE_CARDS.find((c) => c.category === 'beast')!;
    const hero = SAMPLE_CARDS.find((c) => c.category === 'character' && c.effects.every((e) => e.trigger !== 'play'))!;
    const mk = (uid: string, card: typeof beast) => ({
      uid, owner: me, card, attack: card.attack, health: card.health, maxHealth: card.health, keywords: [...card.keywords], barrier: false,
      frozenUntil: 0, summonedTurn: 0, attacksUsed: 0, movedTurn: -1, growthLeft: 0, tags: [],
    });
    s = structuredClone(s);
    s.players[me].front = s.players[me].front.map(() => null);
    s.players[me].back = s.players[me].back.map(() => null);
    s.players[me].hand = [{ iid: 'e1', card: equip }];
    s.players[me].ether = 10;
    s.players[me].front[0] = mk('beast1', beast);
    expect(canPlay(s, s.players[me].hand[0])).toBe(false);
    expect(() => applyAction(s, { type: 'play', iid: 'e1', target: { kind: 'unit', uid: 'beast1' } })).toThrow();
    s.players[me].front[1] = mk('hero1', hero);
    expect(playTargets(s, equip)).toEqual([{ kind: 'unit', uid: 'hero1' }]);
    const after = applyAction(s, { type: 'play', iid: 'e1', target: { kind: 'unit', uid: 'beast1' } });
    expect(after.players[me].front[1]!.attack).toBe(hero.attack + equip.attack);
    expect(after.players[me].front[0]!.attack).toBe(beast.attack);
  });

  it('소환수는 코스트 3 이하에서 예산 +0.5, 토큰 소환이 자주 붙는다', () => {
    let beastSummon = 0;
    let heroSummon = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const t: CardTraits = { seed: seed * 7919, category: 'beast', element: 'fire', presence: 0.25, aggression: 0.5, uniqueness: 0.6, keywordHints: [], count: 1, tags: ['불'], name: 'b', flavor: '' };
      const b = designCard(t);
      const h = designCard({ ...t, category: 'character' });
      if (b.effects.some((e) => e.action === 'summon')) beastSummon++;
      if (h.effects.some((e) => e.action === 'summon')) heroSummon++;
      expect(checkBudget(b).ok).toBe(true);
      if (b.cost <= 3) expect(checkBudget(b).budget).toBe(2 * b.cost + 1.5);
    }
    expect(beastSummon).toBeGreaterThan(heroSummon + 40);
    const herd = designCard({ seed: 5, category: 'beast', element: 'water', presence: 0.3, aggression: 0.5, uniqueness: 0, keywordHints: [], count: 3, tags: [], name: 'h', flavor: '' });
    expect(herd.rarity).toBe('common');
    expect(herd.effects.some((e) => e.action === 'summon')).toBe(true);
  });

  it('AI끼리 100판을 둬도 오류 없이 끝난다', () => {
    let finished = 0;
    const t0 = Date.now();
    for (let g = 0; g < 100; g++) {
      const la = SAMPLE_LEADERS[g % 6];
      const lb = SAMPLE_LEADERS[(g * 5 + 1) % 6];
      const rules = BUILTIN_PRESETS[g % BUILTIN_PRESETS.length].rules;
      const da = autoComplete([], SAMPLE_CARDS, la, lb.element, rules, g);
      const db = autoComplete([], SAMPLE_CARDS, lb, la.element, rules, g + 99);
      let s = createGame(rules, { name: 'A', leader: la, deck: da, isAI: true }, { name: 'B', leader: lb, deck: db, isAI: true }, g + 1);
      for (let t = 0; t < 200 && s.winner === null; t++) s = aiPlayTurn(s);
      if (s.winner !== null) finished++;
    }
    console.log(`100판 ${Date.now() - t0}ms`);
    expect(finished).toBe(100);
  }, 120_000);
});
