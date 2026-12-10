import { describe, expect, it } from 'vitest';
import { SAMPLE_CARDS, SAMPLE_LEADERS } from '../src/data/samples';
import { autoComplete } from '../src/engine/deck';
import { aiPlayTurn } from '../src/engine/ai';
import { STANDARD_RULES } from '../src/data/presets';
import { EVENTS, RELIC_IDS } from '../src/adventure/data';
import {
  buyCard, campRest, campUpgrade, chooseEvent, enter, eventContinue, finishBattle, finishLevelUp, leave, levelReward, newRun,
  pickReward, reachable, removeCard, restartRegion, spendPoint, upgradeCard, type Run,
} from '../src/adventure/run';
import { parseNarration } from '../src/adventure/narrate';

const leader = SAMPLE_LEADERS[0];
const mk = (seed = 7) => newRun({ leader, deck: autoComplete([], SAMPLE_CARDS, leader, null, { ...STANDARD_RULES, deckSize: 15 }, seed), pool: SAMPLE_CARDS, seed });

function playBattle(run: Run): Run {
  let s = run.battle!.state;
  let g = 0;
  while (s.winner === null && g++ < 200) s = aiPlayTurn(s, 40);
  if (s.winner === null) s = { ...s, winner: 1 };
  return finishBattle(run, s);
}

/** 단순한 정책으로 끝까지 진행 */
function autoplay(run: Run, steps = 300): Run {
  for (let i = 0; i < steps; i++) {
    const sc = run.screen;
    if (sc.kind === 'won' || sc.kind === 'lost') return run;
    if (sc.kind === 'map') run = enter(run, reachable(run)[0]);
    else if (sc.kind === 'battle') run = playBattle(run);
    else if (sc.kind === 'reward') run = pickReward(run, 0);
    else if (sc.kind === 'event') run = sc.event.result ? eventContinue(run) : chooseEvent(run, 0);
    else if (sc.kind === 'shop') run = leave(run);
    else if (sc.kind === 'camp') run = sc.done ? leave(run) : campRest(run);
    else if (sc.kind === 'levelup') {
      if (sc.points > 0) run = spendPoint(run, 'str');
      else if (!sc.rewarded) run = levelReward(run, 'hp');
      else run = finishLevelUp(run);
    }
  }
  return run;
}

describe('모험 모드', () => {
  it('지도는 15칸이고 첫 줄에서 보스까지 모두 이어진다', () => {
    for (let seed = 1; seed < 30; seed++) {
      const r = mk(seed);
      expect(r.map.length).toBe(15);
      expect(r.map.filter((n) => n.kind === 'boss').length).toBe(1);
      for (const n of r.map) {
        if (n.row > 0) expect(r.map.some((p) => p.next.includes(n.id))).toBe(true);
        if (n.kind !== 'boss') expect(n.next.length).toBeGreaterThan(0);
      }
      const kinds = new Set(r.map.map((n) => n.kind));
      for (const k of ['battle', 'elite', 'event', 'shop', 'camp', 'boss']) expect(kinds.has(k as never)).toBe(true);
    }
  });

  it('시작 덱 15장, 데이터 개수(사건 15, 유물 20)', () => {
    const r = mk();
    expect(r.deck.length).toBe(15);
    expect(EVENTS.length).toBe(15);
    expect(RELIC_IDS.length).toBe(20);
    expect(reachable(r).length).toBe(2);
    expect(() => enter(r, 'n6-0')).toThrow();
  });

  it('전투: 리더 체력이 이어지고, 이기면 3장 중 1장 + 골드 + 경험치', () => {
    let r = mk(3);
    r = { ...r, hp: 37 };
    r = enter(r, reachable(r)[0]);
    expect(r.screen.kind).toBe('battle');
    expect(r.battle!.state.players[0].hp).toBe(37);
    const s = { ...r.battle!.state, winner: 0 as const };
    const gold = r.gold;
    r = finishBattle(r, s);
    expect(r.screen.kind).toBe('reward');
    if (r.screen.kind !== 'reward') return;
    expect(r.screen.cards.length).toBe(3);
    expect(r.gold).toBeGreaterThan(gold);
    expect(r.xp).toBe(6);
    const n = r.deck.length;
    r = pickReward(r, 1);
    expect(r.deck.length).toBe(n + 1);
    expect(r.screen.kind).toBe('map');
    expect(reachable(r).length).toBeGreaterThan(0);
  });

  it('지면 지역 처음부터 다시(캠페인)', () => {
    let r = mk(4);
    r = enter(r, reachable(r)[0]);
    r = finishBattle(r, { ...r.battle!.state, winner: 1 });
    expect(r.screen.kind).toBe('lost');
    const back = restartRegion(r);
    expect(back.screen.kind).toBe('map');
    expect(back.hp).toBe(50);
    expect(back.at).toBeNull();
    expect(back.checkpoint).toBeTruthy();
  });

  it('사건: 1d20 판정, 결과 기록', () => {
    let r = mk(5);
    r.map[0].kind = 'event';
    r = enter(r, r.map[0].id);
    expect(r.screen.kind).toBe('event');
    r = chooseEvent(r, 0);
    if (r.screen.kind !== 'event') throw new Error();
    const res = r.screen.event.result!;
    expect(res).toBeTruthy();
    if (res.roll !== undefined) {
      expect(res.roll).toBeGreaterThanOrEqual(1);
      expect(res.roll).toBeLessThanOrEqual(20);
    }
    r = eventContinue(r);
    expect(['map', 'battle', 'levelup', 'lost']).toContain(r.screen.kind);
  });

  it('모닥불: 30% 회복 또는 강화 하나만', () => {
    let r = mk(6);
    r.map[0].kind = 'camp';
    r.hp = 20;
    r = enter(r, r.map[0].id);
    const rested = campRest(r);
    expect(rested.hp).toBe(35);
    expect(campUpgrade(rested, rested.deck[0].uid).deck[0].upgraded).toBeFalsy();
    const up = campUpgrade(r, r.deck[0].uid);
    expect(up.deck[0].upgraded).toBe(true);
    expect(up.deck[0].card.name).toContain('★');
  });

  it('강화는 예산 +2 정도(유닛 +1/+1)', () => {
    const unit = SAMPLE_CARDS.find((c) => c.category === 'character')!;
    const u = upgradeCard(unit);
    expect(u.attack).toBe(unit.attack + 1);
    expect(u.health).toBe(unit.health + 1);
    expect(unit.name).not.toContain('★');
  });

  it('상점: 사고, 카드 제거(한 번)', () => {
    let r = mk(8);
    r.map[0].kind = 'shop';
    r.gold = 500;
    r = enter(r, r.map[0].id);
    if (r.screen.kind !== 'shop') throw new Error();
    const price = r.screen.shop.cards[0].price;
    r = buyCard(r, 0);
    expect(r.gold).toBe(500 - price);
    expect(r.deck.length).toBe(16);
    r = removeCard(r, r.deck[0].uid);
    expect(r.deck.length).toBe(15);
    r = removeCard(r, r.deck[0].uid);
    expect(r.deck.length).toBe(15);
  });

  it('레벨업: 능력치 1점 + 최대 체력 +3 또는 특성', () => {
    let r = mk(9);
    r.xp = 11;
    r = enter(r, reachable(r)[0]);
    r = finishBattle(r, { ...r.battle!.state, winner: 0 });
    r = pickReward(r, null);
    expect(r.screen.kind).toBe('levelup');
    expect(r.level).toBe(2);
    if (r.screen.kind !== 'levelup') return;
    const str = r.stats.str;
    r = finishLevelUp(r);
    expect(r.screen.kind).toBe('levelup');
    r = spendPoint(r, 'str');
    r = levelReward(r, (r.screen as { offers: string[] }).offers[0] as never);
    expect(r.traits.length).toBe(1);
    r = finishLevelUp(r);
    expect(r.screen.kind).toBe('map');
    expect(r.stats.str).toBe(str + 1);
  });

  it('끝까지 자동 진행(AI끼리)이 멈추지 않고 끝난다', () => {
    const results: string[] = [];
    for (const seed of [11, 12, 13]) {
      const r = autoplay(mk(seed));
      expect(['won', 'lost']).toContain(r.screen.kind);
      results.push(`${r.screen.kind}:${r.cleared.length}칸 hp${r.hp} lv${r.level}`);
    }
    console.log(results.join(' | '));
  }, 60000);

  it('AI 사건 글 검증', () => {
    expect(parseNarration('{"title":"<b>제목</b>","text":"충분히 긴 사건 글이다."}')).toEqual({ title: 'b제목/b', text: '충분히 긴 사건 글이다.' });
    expect(parseNarration('oops')).toBeNull();
    expect(parseNarration('{"title":"a","text":"짧"}')).toBeNull();
  });
});
