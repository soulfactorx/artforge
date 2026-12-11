// 플레이 테스트에서 찾은 문제들의 회귀 테스트
import { describe, expect, it } from 'vitest';
import { legalActions, profileNextAction } from '../src/engine/aiBrain';
import { autoComplete } from '../src/engine/deck';
import { applyAction, attackTargets, createGame, findUnit, type GameState, type PlayerId, type Unit } from '../src/engine/game';
import { STANDARD_RULES } from '../src/data/presets';
import { SAMPLE_CARDS, SAMPLE_LEADERS } from '../src/data/samples';
import type { Card } from '../src/engine/types';

const card = (name: string) => SAMPLE_CARDS.find((c) => c.name === name)!;

function mk(uid: string, owner: PlayerId, c: Card, over: Partial<Unit> = {}): Unit {
  return {
    uid, owner, card: c, attack: c.attack, health: c.health, maxHealth: c.health, keywords: [...c.keywords], barrier: c.keywords.includes('barrier'),
    frozenUntil: 0, summonedTurn: 0, attacksUsed: 0, movedTurn: -1, growthLeft: 0, tags: c.tags, ...over,
  };
}

/** 양쪽 보드·손패를 비운 새 판 */
function emptyGame(): { s: GameState; me: PlayerId; foe: PlayerId } {
  const leader = SAMPLE_LEADERS[0];
  const deck = autoComplete([], SAMPLE_CARDS, leader, 'neutral', STANDARD_RULES, 1);
  const s = structuredClone(createGame(STANDARD_RULES, { name: 'A', leader, deck }, { name: 'B', leader, deck }, 5));
  for (const p of s.players) {
    p.front = p.front.map(() => null);
    p.back = p.back.map(() => null);
    p.hand = [];
  }
  const me = s.current;
  return { s, me, foe: (1 - me) as PlayerId };
}

describe('위장과 전열', () => {
  it('전열에 위장 유닛만 있으면 근접 유닛이 리더를 칠 수 있다(위장 유닛은 전열을 막지 않음)', () => {
    const { s, me, foe } = emptyGame();
    const hider = card('밤하늘 부엉이'); // 위장
    expect(hider.keywords).toContain('stealth');
    s.players[foe].front[0] = mk('h1', foe, hider);
    s.players[me].front[0] = mk('a1', me, card('골목 길고양이'));
    const t = attackTargets(s, s.players[me].front[0]!);
    expect(t).toEqual([{ kind: 'leader', player: foe }]);
  });

  it('위장 유닛 옆에 보이는 전열 유닛이 있으면 그 유닛만 칠 수 있다', () => {
    const { s, me, foe } = emptyGame();
    s.players[foe].front[0] = mk('h1', foe, card('밤하늘 부엉이'));
    s.players[foe].front[1] = mk('v1', foe, card('골목 길고양이'));
    s.players[me].front[0] = mk('a1', me, card('골목 길고양이'));
    expect(attackTargets(s, s.players[me].front[0]!)).toEqual([{ kind: 'unit', uid: 'v1' }]);
  });
});

describe('AI 자리 잡기', () => {
  it('후열에 있는 근접 유닛을 빈 전열로 옮기는 수를 후보에 넣고, 그 수는 합법이다', () => {
    const { s, me } = emptyGame();
    s.players[me].back[0] = mk('b1', me, card('골목 길고양이'));
    s.players[me].ether = 3;
    const moves = legalActions(s).filter((a) => a.type === 'move');
    expect(moves.length).toBe(1);
    const after = applyAction(s, moves[0]);
    expect(findUnit(after, 'b1')!.row).toBe('front');
  });

  it('공격할 유닛은 후열이 아니라 전열에 낸다(보통 난이도 잡음이 있어도)', () => {
    const charger = SAMPLE_CARDS.find((c) => c.keywords.includes('charge') && !c.keywords.includes('ranged') && c.cost <= 5 && c.effects.every((e) => e.trigger !== 'play'))!;
    for (let seed = 0; seed < 20; seed++) {
      const { s, me } = emptyGame();
      s.seq = seed;
      s.players[me].hand = [{ iid: 'c1', card: charger }];
      s.players[me].ether = charger.cost;
      const a = profileNextAction(s, { style: 'balanced', difficulty: 'normal' });
      expect(a.type).toBe('play');
      if (a.type === 'play') expect(a.slot?.row, `seed ${seed}`).toBe('front');
    }
  });
});
