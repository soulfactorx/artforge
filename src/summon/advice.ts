// SPDX-License-Identifier: AGPL-3.0-or-later
// 초보자용 실시간 힌트: 지금 할 수 있는 행동 요약, 추천 수와 그 이유, 위험 경고.
// 추천 수는 어려움 AI의 판단(이번 턴 끝까지 미리 두어 보기)을 그대로 빌려 씁니다.
import { hasAdvantage } from '../game/hero';
import { Rng } from '../game/rng';
import { SKILLS } from '../game/skills';
import { chooseAction, openThreat } from './ai';
import {
  attackDamage, attackTargets, climaxOn, legalActions, other, powerOf, skillTargets, SUMMON_RULES, unitAt,
  type Action, type Side, type SummonState,
} from './engine';

export interface Advice {
  /** 추천 행동(턴 끝 포함) */
  action: Action;
  /** 추천을 한 줄로 */
  title: string;
  /** 왜 좋은지 */
  why: string;
  /** 지금 할 수 있는 것 요약 */
  can: string[];
  /** 조심할 점 */
  warn: string[];
}

/** 공격하면 대상이 받는 피해, 쓰러뜨리는지, 반격으로 내가 쓰러지는지 */
function attackOutcome(s: SummonState, side: Side, slot: number, tslot: number) {
  const foe = other(side);
  const u = unitAt(s, side, slot)!;
  const v = unitAt(s, foe, tslot)!;
  const dmg = Math.max(0, attackDamage(s, side, slot, { kind: 'unit', side: foe, slot: tslot }) - (v.taunt ? 1 : 0) - v.shield);
  const kills = dmg >= v.hp && !v.reflect;
  const back = kills || v.reflect ? (v.reflect ? dmg : 0) : powerOf(s, foe, tslot) + (climaxOn(s) ? 1 : 0) + (hasAdvantage(v.card.element, u.card.element) ? 1 : 0);
  return { dmg, kills, back, dies: back >= u.hp };
}

function describe(s: SummonState, side: Side, a: Action): { title: string; why: string } {
  const p = s.players[side];
  const foe = other(side);
  const op = s.players[foe];
  switch (a.t) {
    case 'summon': {
      const c = p.hand[a.hand];
      const opp = op.board[a.slot];
      const why = opp
        ? `맞은편 ${opp.card.name}을(를) 막아서 상대가 이 줄로 내 소환사를 칠 수 없게 돼요.`
        : c.swift
          ? '💨신속이라 소환하자마자 공격할 수 있어요. 맞은편이 비어 있어 다음 턴엔 소환사도 노릴 수 있어요.'
          : '맞은편이 빈 줄이라 다음 턴부터 상대 소환사를 직접 칠 수 있어요.';
      return { title: `${c.name}(⚡${c.cost})을(를) ${a.slot + 1}번 칸에 소환`, why: c.cost === p.energy ? `${why} 남은 소환력을 딱 맞게 써요.` : why };
    }
    case 'attack': {
      const u = unitAt(s, side, a.slot)!;
      if (a.target.kind === 'face') {
        const dmg = attackDamage(s, side, a.slot, a.target);
        return { title: `${u.card.name}(으)로 상대 소환사 공격`, why: `소환사에게 ${dmg} 피해(남은 HP ${Math.max(0, op.hp - dmg)}). 맞은편이 비어 있어 칠 수 있어요.` };
      }
      const v = unitAt(s, foe, a.target.slot)!;
      const o = attackOutcome(s, side, a.slot, a.target.slot);
      const why = o.kills
        ? `${o.dmg} 피해로 쓰러뜨려요${o.back === 0 ? '. 쓰러뜨리면 반격을 받지 않아요' : ''}.`
        : o.dies
          ? `${o.dmg} 피해를 주지만 반격 ${o.back}에 내 캐릭터도 쓰러져요. 그래도 맞바꾸는 게 이득이에요.`
          : `${o.dmg} 피해를 주고 반격 ${o.back}은 버텨요.`;
      return { title: `${u.card.name}(으)로 ${v.card.name} 공격`, why };
    }
    case 'skill': {
      const u = unitAt(s, side, a.slot)!;
      const sk = SKILLS[u.card.skill];
      const t = a.target?.kind === 'unit' ? unitAt(s, a.target.side, a.target.slot)?.card.name : a.target?.kind === 'face' ? '상대 소환사' : undefined;
      return { title: `${u.card.name}의 ${sk.icon} ${sk.name}${t ? ` → ${t}` : ''}`, why: '모아 둔 기세(✦)를 지금 쓰면 판세가 가장 좋아져요.' };
    }
    case 'engrave': {
      const c = p.hand[a.hand];
      return { title: `${c.name} 각인(버리고 기세 +${SUMMON_RULES.engraveMomentum})`, why: '지금은 쓰기 어려운 카드예요. 기세로 바꿔서 필살기에 보태요.' };
    }
    case 'move':
      return { title: `${unitAt(s, side, a.slot)!.card.name}을(를) ${a.to + 1}번 칸으로 옮기기 (⚡${SUMMON_RULES.moveCost})`, why: '자리를 옮기면 맞섬이 풀리거나 막을 줄을 지킬 수 있어요.' };
    case 'mulligan':
      return { title: '손패 바꾸기', why: '' };
    case 'end':
      return { title: '턴 끝', why: '지금은 더 할 만한 좋은 행동이 없어요. 턴을 넘기세요.' };
  }
}

/** side 입장의 힌트. 자기 턴이 아니면 null */
export function adviseTurn(s: SummonState, side: Side): Advice | null {
  if (s.phase !== 'play' || s.active !== side) return null;
  const p = s.players[side];
  const acts = legalActions(s);
  const summonable = new Set(acts.flatMap((a) => (a.t === 'summon' ? [a.hand] : []))).size;
  const attackers = p.board.filter((u, i) => u && attackTargets(s, side, i).length).length;
  const faceHitters = p.board.filter((u, i) => u && attackTargets(s, side, i).some((t) => t.kind === 'face')).length;
  const skills = p.board.filter((u, i) => u && skillTargets(s, side, i)).length;
  const can: string[] = [];
  if (summonable) can.push(`소환 ${summonable}장`);
  if (attackers) can.push(`공격 ${attackers}명${faceHitters ? `(소환사 공격 ${faceHitters})` : ''}`);
  if (skills) can.push(`필살기 ${skills}`);
  if (!p.engraved && p.hand.length) can.push('각인');
  if (!can.length) can.push('할 수 있는 행동 없음');

  const warn: string[] = [];
  const threat = openThreat(s, side);
  if (threat >= p.hp) warn.push(`위험! 빈 줄로 들어올 피해 ${threat} ≥ 내 HP ${p.hp}. 빈 줄을 막으세요`);
  else if (threat >= 4) warn.push(`상대가 다음 턴 빈 줄로 ${threat} 피해를 줄 수 있어요`);
  if (p.momentum >= SUMMON_RULES.maxMomentum) warn.push('기세가 가득 찼어요. 더 모이지 않으니 필살기를 쓰세요');
  if (p.hand.length >= SUMMON_RULES.maxHand - 1) warn.push(`손패가 ${p.hand.length}장이에요. ${SUMMON_RULES.maxHand}장이 넘으면 뽑은 카드가 버려져요`);

  const action = chooseAction(s, 'hard', new Rng((s.rng ^ s.turn * 7919) >>> 0));
  if (action.t === 'end' && p.energy > 0 && summonable) warn.push(`소환력 ⚡${p.energy}이 남아요`);
  const { title, why } = describe(s, side, action);
  return { action, title, why, can, warn };
}
