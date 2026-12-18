// SPDX-License-Identifier: AGPL-3.0-or-later
// 전투 연출: 이벤트 하나를 카드 움직임(클래스)과 화면 위 효과(날아가는 것, 선, 터짐)로 바꿉니다.
import type { BattleEvent, Side } from '../game/battle';
import { ROLE_INFO } from '../game/hero';
import { SKILLS } from '../game/skills';
import type { Hero, SkillId } from '../game/types';
import { chance, pickLine, type LineVars, type Situation } from '../game/lines';

/** 카드에 붙는 움직임. aim이 있으면 그 카드 쪽으로 amp만큼 움직여요 */
export interface CardFx {
  cls: string;
  aim?: string;
  amp?: number;
}

/** 화면 위 효과. from/to는 카드 uid 또는 'bar0'/'bar1'(기세 막대) */
export interface Shot {
  kind: 'bolt' | 'slash' | 'beam' | 'pop' | 'burst' | 'sparkle' | 'say';
  /** 말풍선 글 */
  text?: string;
  from: string;
  to?: string;
  icon?: string;
  color?: string;
  /** 시작 지연(ms) */
  delay?: number;
  big?: boolean;
}

export interface EventFx {
  cards: Map<string, CardFx>;
  shots: Shot[];
  /** 이 이벤트를 보여 주는 시간(ms) */
  dur: number;
}

const C = { hit: '#ff5a5a', block: '#6cc4ff', heal: '#5dff9b', gold: '#ffd36b', skill: '#c58bff' };

/** 바로 앞 이벤트들 중 이 공격자가 쓴 필살기(연타·일격처럼 필살기에서 나온 공격인지) */
function skillContext(events: BattleEvent[], idx: number, uid: string): SkillId | null {
  for (let i = idx - 1; i >= 0 && i >= idx - 6; i--) {
    const e = events[i];
    if (e.t === 'skill') return e.uid === uid ? e.skill : null;
    if (e.t === 'hit' || e.t === 'damage' || e.t === 'counter' || e.t === 'ko' || e.t === 'awaken' || e.t === 'trait' || e.t === 'steal') continue;
    return null;
  }
  return null;
}

const skillByName = (name: string) => Object.values(SKILLS).find((s) => s.name === name);

/** 대사를 고를 때 쓰는 전투 정보 */
export interface LineCtx {
  hero: (uid: string) => Hero | undefined;
  /** 이 이벤트까지 반영한 HP와 최대 HP */
  hp: (uid: string) => { hp: number; max: number } | undefined;
  /** 같은 편에서 살아 있는 다른 무대 캐릭터 */
  ally: (uid: string) => string | undefined;
  round: number;
}

/** 이벤트에 맞는 대사(말풍선) */
function linesOf(events: BattleEvent[], idx: number, c: LineCtx): Shot[] {
  const e = events[idx];
  const out: Shot[] = [];
  const key = `${c.round}:${idx}`;
  const nm = (uid?: string) => (uid ? c.hero(uid)?.name : undefined);
  const say = (uid: string, sit: Situation, p: number, vars: LineVars = {}, delay = 0, skill?: SkillId) => {
    const h = c.hero(uid);
    if (!h || chance(`${key}:${uid}:${sit}`) >= p) return false;
    out.push({ kind: 'say', from: uid, text: pickLine(h, sit, key, vars, skill), delay });
    return true;
  };
  switch (e.t) {
    case 'hit': {
      const victim = e.reflected ? e.from.uid : e.to.uid;
      const next = events[idx + 1];
      if (next?.t === 'ko' && next.uid === victim && !e.reflected) {
        say(e.from.uid, 'kill', 1, { t: nm(victim) });
        break;
      }
      let spoke = false;
      if (e.blocked === 'full') spoke = say(e.from.uid, 'blocked', 0.5);
      else if (!skillContext(events, idx, e.from.uid)) spoke = say(e.from.uid, 'attack', 0.4, { t: nm(e.to.uid) });
      if (e.blocked !== 'full') {
        const v = c.hp(victim);
        const d = spoke ? 380 : 220;
        if (v && v.hp > 0 && v.hp <= v.max * 0.3) say(victim, 'pinch', 0.7, {}, d);
        else if (e.amount >= 5) say(victim, 'bigHurt', 0.6, {}, d);
        else if (!spoke) say(victim, 'hurt', 0.25, {}, d);
      }
      break;
    }
    case 'counter':
      say(e.from.uid, 'counter', 0.6, { t: nm(e.to.uid) });
      break;
    case 'guard':
      if (e.uid === e.target) say(e.uid, 'guardSelf', 0.4);
      else say(e.uid, 'guard', 0.6, { a: nm(e.target) });
      break;
    case 'focus':
      say(e.uid, 'focus', 0.5);
      break;
    case 'skill': {
      const h = c.hero(e.uid);
      if (!h) break;
      const sk = SKILLS[e.skill];
      const vars: LineVars = { s: sk.name, t: sk.target === 'enemy' ? nm(e.target) : undefined, a: sk.target === 'ally' ? nm(e.target) : undefined };
      say(e.uid, 'skill', 1, vars, 0, e.skill);
      break;
    }
    case 'heal':
      if (events[idx - 1]?.t === 'skill') say(e.uid, 'healed', 0.6, {}, 250);
      break;
    case 'awaken':
      say(e.uid, 'awaken', 1);
      break;
    case 'ko': {
      say(e.uid, 'ko', 1);
      const a = c.ally(e.uid);
      if (a) say(a, 'allyDown', 0.5, { a: nm(e.uid) }, 550);
      break;
    }
    case 'revive':
      say(e.uid, 'revive', 1);
      break;
    case 'swap':
    case 'push':
      if (e.t === 'swap') say(e.in, 'swapIn', 0.7);
      break;
    case 'enter':
      say(e.uid, 'swapIn', 0.5);
      break;
    case 'idle':
      if (e.reason === 'bound') say(e.uid, 'bound', 0.8);
      break;
  }
  return out;
}

export function fxOf(events: BattleEvent[], idx: number, colorOf: (uid: string) => string, lines?: LineCtx | null): EventFx {
  const res = fxCore(events, idx, colorOf);
  if (lines && events[idx]) {
    const says = linesOf(events, idx, lines);
    if (says.length) {
      res.shots.push(...says);
      const longest = Math.max(...says.map((x) => (x.text?.length ?? 0) * 45 + (x.delay ?? 0)));
      res.dur = Math.max(res.dur, Math.min(1700, 750 + longest));
    }
  }
  return res;
}

function fxCore(events: BattleEvent[], idx: number, colorOf: (uid: string) => string): EventFx {
  const e = events[idx];
  const cards = new Map<string, CardFx>();
  const shots: Shot[] = [];
  let dur = 700;
  if (!e) return { cards, shots, dur };
  switch (e.t) {
    case 'hit': {
      const sk = skillContext(events, idx, e.from.uid);
      const victim = e.reflected ? e.from.uid : e.to.uid;
      const big = e.amount >= 5;
      if (sk && SKILLS[sk].target === 'enemy') {
        // 필살기 공격: 시전자가 크게 앞으로, 필살기 아이콘이 날아감
        cards.set(e.from.uid, { cls: 'fx-lunge fx-power', aim: e.to.uid, amp: 0.32 });
        shots.push({ kind: 'bolt', from: e.from.uid, to: e.to.uid, icon: SKILLS[sk].icon, color: colorOf(e.from.uid), delay: 120, big: true });
      } else {
        cards.set(e.from.uid, { cls: 'fx-lunge', aim: e.to.uid, amp: 0.5 });
      }
      if (e.blocked === 'full') {
        cards.set(e.to.uid, { cls: 'fx-blocked' });
        shots.push({ kind: 'burst', from: e.to.uid, icon: '🛡', color: C.block, delay: 260 });
      } else if (e.reflected) {
        cards.set(e.to.uid, { cls: 'fx-reflect' });
        cards.set(e.from.uid, { cls: 'fx-lunge fx-hurt-late', aim: e.to.uid, amp: 0.4 });
        shots.push({ kind: 'bolt', from: e.to.uid, to: e.from.uid, icon: '🪞', color: C.block, delay: 330 });
        shots.push({ kind: 'slash', from: e.to.uid, to: victim, color: C.hit, delay: 560, big });
      } else {
        cards.set(e.to.uid, { cls: `fx-hurt${big ? ' big' : ''}${e.blocked === 'half' ? ' half' : ''}` });
        shots.push({ kind: 'slash', from: e.from.uid, to: e.to.uid, color: e.blocked === 'half' ? C.block : C.hit, delay: 240, big });
      }
      dur = e.reflected ? 1000 : 820;
      break;
    }
    case 'counter':
      cards.set(e.from.uid, { cls: 'fx-lunge fx-counter', aim: e.to.uid, amp: 0.3 });
      cards.set(e.to.uid, { cls: 'fx-hurt' });
      shots.push({ kind: 'bolt', from: e.from.uid, to: e.to.uid, icon: '🛡', color: C.block, delay: 80 });
      dur = 720;
      break;
    case 'damage': {
      const sk = skillByName(e.source);
      const icon = sk?.icon ?? (e.source === '등장기' ? ROLE_INFO.striker.icon : e.source === '특성' ? '✧' : '💥');
      cards.set(e.from.uid, { cls: 'fx-cast-small' });
      cards.set(e.to.uid, { cls: 'fx-hurt' });
      shots.push({ kind: 'bolt', from: e.from.uid, to: e.to.uid, icon, color: colorOf(e.from.uid), delay: 60 });
      dur = 650;
      break;
    }
    case 'guard':
      if (e.uid === e.target) cards.set(e.uid, { cls: 'fx-guard-self' });
      else {
        cards.set(e.uid, { cls: 'fx-guard', aim: e.target, amp: 0.22 });
        cards.set(e.target, { cls: 'fx-shielded' });
        shots.push({ kind: 'beam', from: e.uid, to: e.target, color: C.block });
      }
      shots.push({ kind: 'pop', from: e.target, icon: '🛡', color: C.block, delay: 150 });
      dur = 650;
      break;
    case 'focus':
      cards.set(e.uid, { cls: 'fx-focus' });
      shots.push({ kind: 'sparkle', from: e.uid, icon: '✦', color: C.gold });
      shots.push({ kind: 'bolt', from: e.uid, to: `bar${e.side}`, icon: '●', color: C.gold, delay: 300 });
      dur = 700;
      break;
    case 'skill': {
      const sk = SKILLS[e.skill];
      cards.set(e.uid, { cls: 'fx-cast' });
      shots.push({ kind: 'pop', from: e.uid, icon: sk.icon, color: colorOf(e.uid), big: true });
      if (e.target) {
        shots.push({ kind: 'beam', from: e.uid, to: e.target, color: sk.target === 'ally' ? C.heal : colorOf(e.uid), delay: 200 });
        if (!cards.has(e.target)) cards.set(e.target, { cls: sk.target === 'ally' ? 'fx-blessed' : 'fx-marked' });
      }
      dur = 900;
      break;
    }
    case 'heal':
    case 'rest':
      cards.set(e.uid, { cls: 'fx-heal' });
      shots.push({ kind: 'sparkle', from: e.uid, icon: '✚', color: C.heal });
      dur = 620;
      break;
    case 'awaken':
      cards.set(e.uid, { cls: 'fx-awaken' });
      shots.push({ kind: 'burst', from: e.uid, icon: '🔆', color: C.gold, big: true });
      dur = 800;
      break;
    case 'ko':
      cards.set(e.uid, { cls: 'fx-ko' });
      shots.push({ kind: 'burst', from: e.uid, icon: '💀', color: '#fff', big: true });
      dur = 950;
      break;
    case 'idle':
      cards.set(e.uid, { cls: e.reason === 'bound' ? 'fx-bound' : 'fx-idle' });
      if (e.reason === 'bound') shots.push({ kind: 'pop', from: e.uid, icon: '⛓', color: '#bbb' });
      dur = 520;
      break;
    case 'swap':
    case 'push':
      cards.set(e.out, { cls: e.t === 'push' ? 'fx-pushed' : 'fx-out' });
      cards.set(e.in, { cls: 'fx-in' });
      shots.push({ kind: 'beam', from: e.out, to: e.in, color: e.t === 'push' ? C.hit : '#ddd' });
      dur = 760;
      break;
    case 'enter':
    case 'entry':
      cards.set(e.uid, { cls: 'fx-in' });
      if (e.t === 'entry') shots.push({ kind: 'pop', from: e.uid, icon: ROLE_INFO[e.role].icon, color: colorOf(e.uid) });
      dur = 650;
      break;
    case 'revive':
      cards.set(e.uid, { cls: 'fx-revive' });
      shots.push({ kind: 'burst', from: e.uid, icon: '🕊️', color: '#fff', big: true });
      dur = 850;
      break;
    case 'steal': {
      const other: Side = e.side === 0 ? 1 : 0;
      for (let i = 0; i < Math.min(3, e.amount); i++) shots.push({ kind: 'bolt', from: `bar${other}`, to: `bar${e.side}`, icon: '●', color: C.gold, delay: i * 110 });
      dur = 800;
      break;
    }
    case 'trait':
      cards.set(e.uid, { cls: 'fx-trait' });
      shots.push({ kind: 'pop', from: e.uid, icon: '✧', color: C.skill });
      dur = 650;
      break;
  }
  return { cards, shots, dur };
}
