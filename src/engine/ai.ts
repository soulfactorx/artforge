// AI 대전 상대(난이도 1단계): 비싼 카드부터 내고, 이득인 교환을 찾고, 아니면 얼굴을 친다.
import { isUnit } from './budget';
import { needsChoice } from './designer';
import {
  applyAction,
  attackTargets,
  canAttack,
  canPlay,
  effectiveCost,
  canUseSkill,
  choiceTargets,
  findUnit,
  playableSlots,
  playTargets,
  units,
  type GameAction,
  type GameState,
  type TargetRef,
} from './game';
import type { Card, Effect } from './types';
import { DEFAULT_PROFILE, profileNextAction, type AiProfile } from './aiBrain';

function unitValue(s: GameState, t: TargetRef): number {
  if (t.kind === 'leader') return 0;
  const f = findUnit(s, t.uid);
  return f ? f.unit.attack * 2 + f.unit.health : 0;
}

function bestChoice(s: GameState, e: Effect | undefined, targets: TargetRef[], isEquip: boolean): TargetRef | undefined {
  if (!targets.length) return undefined;
  if (isEquip || (e && (e.action === 'buff' || e.action === 'grantBarrier' || e.action === 'heal'))) {
    // 아군: 가장 강한 유닛
    return [...targets].sort((a, b) => unitValue(s, b) - unitValue(s, a))[0];
  }
  if (e && e.action === 'damage') {
    // 죽일 수 있는 가장 비싼 유닛, 없으면 리더
    const killable = targets.filter((t) => {
      if (t.kind !== 'unit') return false;
      const f = findUnit(s, t.uid);
      return !!f && !f.unit.barrier && f.unit.health <= e.amount;
    });
    if (killable.length) return killable.sort((a, b) => unitValue(s, b) - unitValue(s, a))[0];
    const leader = targets.find((t) => t.kind === 'leader');
    if (leader) return leader;
  }
  return [...targets].sort((a, b) => unitValue(s, b) - unitValue(s, a))[0];
}

function choosePlay(s: GameState): GameAction | null {
  const p = s.players[s.current];
  const hand = [...p.hand].filter((h) => canPlay(s, h)).sort((a, b) => b.card.cost - a.card.cost);
  for (const hc of hand) {
    const card: Card = hc.card;
    const targets = playTargets(s, card);
    const choiceEffect = card.effects.find((e) => e.trigger === 'play' && needsChoice(e));
    if (card.category === 'spell' && choiceEffect && !targets.length) continue;
    // 효과 없는 버프성 마법을 빈 보드에 쓰지 않기
    if (card.category === 'spell' && choiceEffect?.target === 'chosenAllyUnit' && !units(p).length) continue;
    const target = bestChoice(s, choiceEffect, targets, card.category === 'equipment');
    if (isUnit(card.category)) {
      const slots = playableSlots(s, card);
      const slot = slots[0];
      if (!slot) continue;
      return { type: 'play', iid: hc.iid, slot, target };
    }
    return { type: 'play', iid: hc.iid, target };
  }
  return null;
}

function chooseAttack(s: GameState): GameAction | null {
  const p = s.players[s.current];
  for (const u of units(p)) {
    if (!canAttack(s, u)) continue;
    const targets = attackTargets(s, u);
    // 1) 살아남으면서 죽일 수 있는 교환
    let best: TargetRef | null = null;
    let bestScore = -Infinity;
    for (const t of targets) {
      if (t.kind === 'leader') continue;
      const f = findUnit(s, t.uid)!;
      const kills = !f.unit.barrier && f.unit.health <= u.attack;
      const ranged = u.keywords.includes('ranged');
      const survives = ranged || u.barrier || f.unit.attack < u.health;
      const score = (kills ? 10 + unitValue(s, t) : 0) + (survives ? 5 : -unitValue(s, { kind: 'unit', uid: u.uid }));
      if (kills && score > bestScore) {
        best = t;
        bestScore = score;
      }
    }
    const leader = targets.find((t) => t.kind === 'leader');
    if (best && (bestScore >= 15 || !leader)) return { type: 'attack', uid: u.uid, target: best };
    if (leader) return { type: 'attack', uid: u.uid, target: leader };
    if (best) return { type: 'attack', uid: u.uid, target: best };
    // 수호에 막혀 있으면 그냥 들이받기
    if (targets.length) return { type: 'attack', uid: u.uid, target: targets[0] };
  }
  return null;
}

function chooseSkill(s: GameState): GameAction | null {
  if (!canUseSkill(s)) return null;
  const p = s.players[s.current];
  const e = p.leader.skill;
  if (needsChoice(e)) {
    const targets = choiceTargets(s, s.current, e.target);
    const t = bestChoice(s, e, targets, false);
    return t ? { type: 'skill', target: t } : null;
  }
  if (e.action === 'heal' && p.hp >= p.maxHp) return null;
  return { type: 'skill' };
}

/** 예전 규칙형 AI(빠름). 성격 AI가 실패할 때 대신 둡니다 */
export function classicNextAction(s: GameState): GameAction {
  return choosePlay(s) ?? chooseSkill(s) ?? chooseAttack(s) ?? { type: 'endTurn' };
}

/** 코어 규칙 멀리건: 첫 턴에 코스트 5 이상 카드를 바꿉니다(에이스는 남김) */
export function aiMulligan(s: GameState): GameAction | null {
  if (s.pending) return null;
  const p = s.players[s.current];
  if (!p.mulligan) return null;
  return { type: 'mulligan', iids: p.hand.filter((h) => !h.ace && h.card.cost >= 5).map((h) => h.iid) };
}

/** 여명석(에테르 +1)은 한 수 앞만 보는 평가로는 손해로 보이니, 그걸로 더 비싼 카드를 낼 수 있을 때 씁니다 */
export function aiDawnStone(s: GameState): GameAction | null {
  if (s.pending) return null;
  const p = s.players[s.current];
  const stone = p.hand.find((h) => h.card.cost === 0 && h.card.effects.length === 1 && h.card.effects[0].action === 'gainEther' && canPlay(s, h));
  if (!stone) return null;
  const opens = p.hand.some((h) => h !== stone && effectiveCost(s, h.card) === p.ether + stone.card.effects[0].amount);
  const nothingNow = !p.hand.some((h) => h !== stone && canPlay(s, h));
  return opens && (nothingNow || p.ether >= 1) ? { type: 'play', iid: stone.iid } : null;
}

/** 다음 한 수. 둘 게 없으면 턴 종료 */
export function aiNextAction(s: GameState, profile?: AiProfile): GameAction {
  const m = aiMulligan(s) ?? aiDawnStone(s);
  if (m) return m;
  try {
    return profileNextAction(s, profile ?? DEFAULT_PROFILE);
  } catch {
    return classicNextAction(s);
  }
}

/** 턴 전체를 진행(테스트·시뮬레이션용) */
export function aiPlayTurn(s: GameState, maxSteps = 60, profile?: AiProfile): GameState {
  const me = s.current;
  let cur = s;
  for (let i = 0; i < maxSteps && cur.winner === null && cur.current === me; i++) {
    cur = applyAction(cur, aiNextAction(cur, profile));
  }
  if (cur.winner === null && cur.current === me) cur = applyAction(cur, { type: 'endTurn' });
  return cur;
}
