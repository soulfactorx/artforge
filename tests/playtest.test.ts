// 플레이 테스트에서 찾은 문제들의 회귀 테스트
import { describe, expect, it } from 'vitest';
import { legalActions, profileNextAction } from '../src/engine/aiBrain';
import { autoComplete } from '../src/engine/deck';
import { attackTargets, createGame, type GameState, type PlayerId, type Unit } from '../src/engine/game';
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

describe('한 줄 전장', () => {
  it('위장하지 않은 적 유닛과 리더를 모두 칠 수 있다(예전 후열 칸에 있어도)', () => {
    const { s, me, foe } = emptyGame();
    s.players[foe].front[0] = mk('f1', foe, card('골목 길고양이'));
    s.players[foe].front[1] = mk('h1', foe, card('밤하늘 부엉이')); // 위장
    s.players[foe].back = [mk('b1', foe, card('골목 길고양이'))];
    s.players[me].back = [mk('a1', me, card('골목 길고양이'))];
    const t = attackTargets(s, s.players[me].back[0]!);
    expect(t).toEqual([{ kind: 'unit', uid: 'f1' }, { kind: 'unit', uid: 'b1' }, { kind: 'leader', player: foe }]);
  });

  it('수호가 있으면 수호 유닛만 칠 수 있다', () => {
    const { s, me, foe } = emptyGame();
    const guard = SAMPLE_CARDS.find((c) => c.keywords.includes('guard') && !c.keywords.includes('stealth'))!;
    s.players[foe].front[0] = mk('f1', foe, card('골목 길고양이'));
    s.players[foe].front[3] = mk('g1', foe, guard);
    s.players[me].front[0] = mk('a1', me, card('골목 길고양이'));
    expect(attackTargets(s, s.players[me].front[0]!)).toEqual([{ kind: 'unit', uid: 'g1' }]);
  });

  it('기본 전장은 6칸이고 AI는 이동 수를 두지 않는다', () => {
    const { s, me } = emptyGame();
    expect(s.players[me].front.length + s.players[me].back.length).toBe(6);
    s.players[me].hand = [{ iid: 'c1', card: card('골목 길고양이') }];
    s.players[me].ether = 5;
    const acts = legalActions(s);
    expect(acts.filter((a) => a.type === 'play').length).toBe(1);
    expect(acts.map((a) => a.type as string)).not.toContain('move');
    expect(['play', 'skill', 'endTurn']).toContain(profileNextAction(s, { style: 'balanced', difficulty: 'normal' }).type);
  });
});
