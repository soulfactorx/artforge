// SPDX-License-Identifier: AGPL-3.0-or-later
// 소환 대전 화면: 위가 상대, 아래가 나. 손패를 눌러 빈칸에 소환하고, 내 캐릭터를 눌러 공격 대상을 고릅니다.
import { useEffect, useMemo, useRef, useState, type HTMLAttributes, type PointerEvent as RPointerEvent } from 'react';
import { chance, pickLine, type Situation } from '../../game/lines';
import { SKILLS } from '../../game/skills';
import { Rng } from '../../game/rng';
import type { Hero, SkillId } from '../../game/types';
import { AI_LEVEL_NAME, chooseAction, chooseMulligan, type SummonAiLevel } from '../../summon/ai';
import { summonTraitText, type SummonCard } from '../../summon/card';
import {
  apply, attackDamage, attackTargets, IllegalAction, powerOf, roundOf, skillCost, skillTargets, SUMMON_RULES, SUMMON_SKILLS,
  type Action, type Side, type SummonEvent, type SummonState, type Target, type Unit,
} from '../../summon/engine';
import { adviseTurn } from '../../summon/advice';
import { CardDetail } from './CardDetail';
import { deckActions, useDecks } from './decks';
import { SummonCardView } from './SummonCardView';
import { SUMMON_ROLE_TEXT } from './DeckEditor';
import { clearSummonSave, writeSummonSave, type LogLine } from './save';

const ME: Side = 0;
const FOE: Side = 1;
type Sel = { k: 'hand'; i: number } | { k: 'unit'; slot: number } | { k: 'skill'; slot: number } | { k: 'engrave' } | null;

type DetailRef = { k: 'hand'; i: number } | { k: 'unit'; side: Side; slot: number } | null;

interface Props {
  initial: SummonState;
  heroes: Map<string, Hero>;
  level: SummonAiLevel;
  /** 상대 덱 이름(이어하기 저장용) */
  foeLabel: string;
  initialLog?: LogLine[];
  /** 첫 대전 안내를 보여 줄지 */
  tutorial: boolean;
  onTutorialDone: () => void;
  /** keep: 판을 저장해 두고 나가기(나중에 이어하기) */
  onExit: (keep?: boolean) => void;
  onRematch: () => void;
}

const TUTORIAL: { title: string; text: string }[] = [
  { title: '소환하기', text: '손패 카드를 눌러 고른 뒤 빛나는 빈칸을 누르면 소환돼요. 카드를 칸으로 끌어다 놓아도 돼요. 카드 왼쪽 위 ⚡숫자만큼 소환력을 써요.' },
  { title: '공격하기', text: '소환한 캐릭터는 다음 턴부터 공격해요(💨신속은 바로). 초록 테두리 캐릭터를 누르면 칠 수 있는 대상이 빨갛게 빛나고 예상 피해(⚔)가 떠요. 💀는 쓰러뜨린다는 뜻이에요.' },
  { title: '맞섬', text: '바로 맞은편 칸에 적이 있으면 상대 소환사를 칠 수 없어요(🔒). 맞은편이 빈 줄을 노리고, 내 빈 줄은 막아 두세요.' },
  { title: '상세보기와 필살기', text: '어떤 카드든 길게 누르면(PC는 오른쪽 클릭) 상세보기가 열려요. 필살기는 기세(✦)를 쓰고, 각인으로 손패 1장을 버려 기세 +2를 얻을 수 있어요.' },
  { title: '기록', text: '위쪽 "기록"에서 지금까지의 흐름을 한 줄씩 볼 수 있어요. 상대 소환사의 HP를 먼저 0으로 만들면 이겨요!' },
];

interface Float {
  text: string;
  cls: 'dmg' | 'heal' | 'info';
}
interface Anim {
  d: SummonState;
  key: number;
  actor?: { side: Side; slot: number; dx: number; dy: number; kind: 'attack' | 'skill' };
  floats: Map<string, Float[]>;
  faceFloats: [Float[], Float[]];
  ghosts: { side: Side; slot: number; unit: Unit }[];
  summoned: Set<string>;
  banner?: string;
  drawn?: number;
  /** 캐릭터 대사(한 행동에 하나) */
  speech?: { uid: string; text: string };
}

/** 행동 결과(이벤트)를 화면 연출로: 떠오르는 숫자, 쓰러지는 캐릭터, 새로 소환된 캐릭터, 턴 알림 */
function impactOf(ev: SummonEvent[], before: SummonState, after: SummonState, key: number): Omit<Anim, 'd' | 'key' | 'actor'> {
  const floats = new Map<string, Float[]>();
  const add = (uid: string, f: Float) => floats.set(uid, [...(floats.get(uid) ?? []), f]);
  const faceFloats: [Float[], Float[]] = [[], []];
  const ghosts: Anim['ghosts'] = [];
  const summoned = new Set<string>();
  let banner: string | undefined;
  let drawn: number | undefined;
  for (const e of ev) {
    if (e.t === 'damage') add(e.uid, { text: `-${e.amount}`, cls: 'dmg' });
    else if (e.t === 'heal') add(e.uid, { text: `+${e.amount}`, cls: 'heal' });
    else if (e.t === 'awaken') add(e.uid, { text: '각성!', cls: 'info' });
    else if (e.t === 'trait') add(e.uid, { text: '✧특성', cls: 'info' });
    else if (e.t === 'reflect') add(e.uid, { text: '🪞반사', cls: 'info' });
    else if (e.t === 'face' || e.t === 'fatigue') faceFloats[e.side].push({ text: `-${e.amount}`, cls: 'dmg' });
    else if (e.t === 'summon') summoned.add(e.uid);
    else if (e.t === 'turn') banner = e.side === ME ? '내 턴' : '상대 턴';
    else if (e.t === 'climax') banner = '🔥 클라이맥스!';
    else if (e.t === 'draw' && e.side === ME && e.card) drawn = after.players[ME].hand.length - 1;
    else if (e.t === 'ko') {
      for (const side of [0, 1] as Side[]) {
        const slot = before.players[side].board.findIndex((u) => u?.uid === e.uid);
        if (slot >= 0 && !after.players[side].board[slot]) ghosts.push({ side, slot, unit: before.players[side].board[slot]! });
        // 같은 행동 안에서 소환되자마자 쓰러진 경우는 연출 생략
      }
    }
  }
  const speech = speechOf(ev, before, after, key);
  return { floats, faceFloats, ghosts, summoned, banner, drawn, speech };
}

/** 행동에 어울리는 대사 하나: 필살기 > 처치 > 쓰러짐 > 소환(가끔) */
function speechOf(ev: SummonEvent[], before: SummonState, after: SummonState, key: number): Anim['speech'] {
  const card = (uid: string) => (findUnit(after, uid) ?? findUnit(before, uid))?.card;
  const say = (uid: string, sit: Situation, skill?: SkillId, t?: string) => {
    const c = card(uid);
    return c ? { uid, text: pickLine({ id: c.heroId, role: c.role }, sit, `${key}`, { t }, skill) } : undefined;
  };
  const sk = ev.find((e) => e.t === 'skill');
  if (sk && sk.t === 'skill') {
    const u = before.players[sk.side].board[sk.slot];
    if (u) return say(u.uid, 'skill', sk.skill);
  }
  const atk = ev.find((e) => e.t === 'attack');
  const ko = ev.find((e) => e.t === 'ko');
  if (atk && atk.t === 'attack' && ko && ko.t === 'ko' && ko.side !== atk.side) {
    const u = before.players[atk.side].board[atk.slot];
    if (u && findUnit(after, u.uid)) return say(u.uid, 'kill', undefined, card(ko.uid)?.name);
  }
  if (ko && ko.t === 'ko' && chance(`${key}:ko`) < 0.6) return say(ko.uid, 'ko');
  const sm = ev.find((e) => e.t === 'summon');
  if (sm && sm.t === 'summon' && chance(`${key}:sm`) < 0.45) return say(sm.uid, 'start');
  return undefined;
}

function findUnit(s: SummonState, uid: string): Unit | null {
  for (const p of s.players) for (const u of p.board) if (u?.uid === uid) return u;
  return null;
}

function eventLine(e: SummonEvent, before: SummonState, after: SummonState): LogLine | null {
  const text = eventText(e, before, after);
  if (!text) return null;
  const kind: LogLine['kind'] = e.t === 'turn' ? 'turn' : e.t === 'win' || e.t === 'climax' ? 'end' : text.startsWith('  ') ? 'sub' : 'act';
  const side = 'side' in e ? e.side : null;
  return { text: text.trim(), side, kind };
}

function eventText(e: SummonEvent, before: SummonState, after: SummonState): string | null {
  const nm = (uid: string) => (findUnit(after, uid) ?? findUnit(before, uid))?.card.name ?? '캐릭터';
  const who = (s: Side) => (s === ME ? '나' : '상대');
  const slotName = (s: SummonState, side: Side, slot: number) => s.players[side].board[slot]?.card.name ?? '캐릭터';
  switch (e.t) {
    case 'turn':
      return `${who(e.side)}의 턴 · 라운드 ${Math.ceil(e.turn / 2)} · 소환력 ⚡${e.energy}`;
    case 'summon': {
      const u = findUnit(after, e.uid) ?? null;
      return `${who(e.side)}: ${nm(e.uid)} 소환 (⚡${u?.card.cost ?? '?'}, ${e.slot + 1}번 칸)`;
    }
    case 'draw':
      return e.burned ? `  ${who(e.side)}: 손패가 가득 차서 뽑은 카드가 버려짐` : null;
    case 'heal':
      return `  ${nm(e.uid)} 체력 +${e.amount}`;
    case 'momentum':
      return null;
    case 'engrave':
      return `${who(e.side)}: 카드 1장 각인, 기세 +${e.gain}`;
    case 'attack': {
      const a = slotName(before, e.side, e.slot);
      const t = e.target.kind === 'face' ? `${who(e.target.side)} 소환사` : slotName(before, e.target.side, e.target.slot);
      return `${who(e.side)}: ${a} ⚔→ ${t} (${e.amount})`;
    }
    case 'damage':
      return `  ${nm(e.uid)} -${e.amount}`;
    case 'face':
      return `  ${who(e.side)} 소환사 -${e.amount}`;
    case 'counter':
      return `  ${slotName(before, e.side, e.slot)}의 반격 (${e.amount})`;
    case 'reflect':
      return `  ${nm(e.uid)}의 반사! ${e.amount} 피해를 돌려줌`;
    case 'overflow':
      return `  돌파! 소환사에게 ${e.amount}`;
    case 'skill': {
      const t = e.target ? (e.target.kind === 'face' ? ` → ${who(e.target.side)} 소환사` : ` → ${slotName(before, e.target.side, e.target.slot)}`) : '';
      return `${who(e.side)}: ${slotName(before, e.side, e.slot)}의 ${SKILLS[e.skill].icon} ${SKILLS[e.skill].name}${t}`;
    }
    case 'awaken':
      return `  ${nm(e.uid)} 각성 🔆`;
    case 'trait': {
      const c = (findUnit(after, e.uid) ?? findUnit(before, e.uid))?.card;
      return `  ${nm(e.uid)}의 특성: ${c?.trait ? summonTraitText(c.trait) : '발동'}`;
    }
    case 'ko':
      return `  ${nm(e.uid)} 쓰러짐`;
    case 'fatigue':
      return `${who(e.side)}: 덱이 비어 ${e.amount} 피해`;
    case 'climax':
      return '클라이맥스! 이제 모든 공격 피해 +1';
    case 'move':
      return `${who(e.side)}: ${slotName(after, e.side, e.to)} ${e.from + 1}→${e.to + 1}번 칸`;
    case 'win':
      return e.winner === 'draw' ? '무승부' : e.winner === ME ? '승리!' : '패배';
    default:
      return null;
  }
}

export function SummonBattle({ initial, heroes, level, foeLabel, initialLog, tutorial, onTutorialDone, onExit, onRematch }: Props) {
  const [state, setS] = useState<SummonState>(initial);
  const [anim, setAnim] = useState<Anim | null>(null);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  /** 화면에 보이는 상태(애니메이션 중에는 행동 전·후 상태를 차례로 보여 줌) */
  const s = anim ? anim.d : state;
  const [sel, setSel] = useState<Sel>(null);
  const [log, setLog] = useState<LogLine[]>(initialLog ?? []);
  const [replace, setReplace] = useState<number[]>([]);
  const [showLog, setShowLog] = useState(false);
  const [menu, setMenu] = useState(false);
  const [detail, setDetail] = useState<DetailRef>(null);
  const [guide, setGuide] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ i: number; x: number; y: number } | null>(null);
  const rng = useRef(new Rng(initial.rng ^ 0x5eed));
  const me = s.players[ME];
  const foe = s.players[FOE];
  const myTurn = !anim && s.phase === 'play' && s.active === ME;
  const hintsOn = useDecks().hints;
  /** 초보자 힌트: 내 턴마다 추천 수와 이유 */
  const advice = useMemo(() => (hintsOn && !anim && state.phase === 'play' && state.active === ME ? adviseTurn(state, ME) : null), [state, hintsOn, anim]);
  const adv = advice?.action;
  const advHand = adv && (adv.t === 'summon' || adv.t === 'engrave') ? adv.hand : -1;
  const advUnit = adv && (adv.t === 'attack' || adv.t === 'skill' || adv.t === 'move') ? adv.slot : -1;
  const advSlot = adv?.t === 'summon' ? adv.slot : adv?.t === 'move' ? adv.to : -1;
  const advTarget = adv && (adv.t === 'attack' || adv.t === 'skill') ? adv.target : undefined;
  const isAdvTarget = (side: Side, slot: number | 'face') =>
    !sel && !!advTarget && advTarget.side === side && (slot === 'face' ? advTarget.kind === 'face' : advTarget.kind === 'unit' && advTarget.slot === slot);
  /** 추천 수를 단계별로 보여 주기: 먼저 카드/캐릭터를 고르게 하고, 그다음 칸/대상 */
  const followAdvice = () => {
    if (!adv || !myTurn) return;
    run(adv);
  };

  useEffect(() => {
    document.body.classList.add('in-summon');
    // 길게 누를 때 글자 선택이 시작되지 않게
    const block = (e: Event) => e.preventDefault();
    document.addEventListener('selectstart', block);
    return () => {
      document.body.classList.remove('in-summon');
      document.removeEventListener('selectstart', block);
    };
  }, []);

  // 행동이 끝날 때마다 저장(앱을 닫아도 이어하기)
  useEffect(() => {
    if (state.phase === 'play') writeSummonSave({ state, log, level, foeLabel });
    else if (state.phase === 'over') clearSummonSave();
  }, [state, log, level, foeLabel]);

  // 첫 대전 안내: 내 첫 턴에
  useEffect(() => {
    if (tutorial && guide === null && state.phase === 'play' && state.active === ME && !anim) setGuide(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tutorial, state.phase, state.active, anim]);

  const later = (ms: number, f: () => void) => timers.current.push(window.setTimeout(f, ms));
  const run = (a: Action) => {
    const before = state;
    let r: ReturnType<typeof apply>;
    try {
      r = apply(before, a);
    } catch (err) {
      if (!(err instanceof IllegalAction)) throw err;
      setSel(null);
      return;
    }
    const after = r.state;
    const ev = r.events;
    const lines = ev.map((e) => eventLine(e, before, after)).filter((x): x is LogLine => !!x);
    setLog((l) => [...l, ...lines].slice(-300));
    setSel(null);
    setDetail(null);
    if (a.t === 'mulligan') {
      setS(after);
      return;
    }
    const key = Date.now();
    const impact = impactOf(ev, before, after, key);
    const finish = () => {
      setS(after);
      setAnim(null);
    };
    const lead = ev.find((e) => e.t === 'attack' || e.t === 'skill');
    const hold = 520 + (impact.ghosts.length ? 380 : 0) + (impact.banner ? 450 : 0) + (impact.speech ? 450 : 0);
    if (lead && (lead.t === 'attack' || lead.t === 'skill')) {
      const actor = { side: lead.side, slot: lead.slot };
      const tgt = lead.target;
      let dx = 0;
      let dy = 0;
      if (lead.t === 'attack' && tgt) {
        dx = tgt.kind === 'unit' ? (tgt.slot - lead.slot) * 100 : 0;
        dy = (lead.side === ME ? -1 : 1) * (tgt.kind === 'face' ? 150 : 110);
      }
      setAnim({ d: before, key, actor: { ...actor, dx, dy, kind: lead.t }, floats: new Map(), faceFloats: [[], []], ghosts: [], summoned: new Set() });
      later(lead.t === 'attack' ? 380 : 420, () => setAnim({ d: after, key: key + 1, ...impact }));
      later((lead.t === 'attack' ? 380 : 420) + hold, finish);
    } else {
      setAnim({ d: after, key, ...impact });
      later(hold, finish);
    }
  };

  // 상대(AI) 턴: 한 행동씩 천천히
  useEffect(() => {
    if (state.phase === 'mulligan' && !state.players[FOE].mulliganDone) {
      setS(apply(state, { t: 'mulligan', side: FOE, replace: chooseMulligan(state, FOE) }).state);
      return;
    }
    if (anim || state.phase !== 'play' || state.active !== FOE) return;
    const id = window.setTimeout(() => run(chooseAction(state, level, rng.current)), 380);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, anim]);

  const targets: Target[] = useMemo(() => {
    if (!myTurn || !sel) return [];
    if (sel.k === 'unit') return attackTargets(s, ME, sel.slot);
    if (sel.k === 'skill') return skillTargets(s, ME, sel.slot) ?? [];
    return [];
  }, [s, sel, myTurn]);
  const isTarget = (side: Side, slot: number | 'face') => targets.some((t) => t.side === side && (slot === 'face' ? t.kind === 'face' : t.kind === 'unit' && t.slot === slot));

  const hero = (heroId: string) => heroes.get(heroId);
  const canSummonHere = (slot: number) => myTurn && (sel?.k === 'hand' || drag !== null) && !me.board[slot];
  const canMoveHere = (slot: number) =>
    myTurn && sel?.k === 'unit' && !me.board[slot] && Math.abs(sel.slot - slot) === 1 && me.energy >= SUMMON_RULES.moveCost;

  const clickMySlot = (slot: number) => {
    if (!myTurn) return;
    const u = me.board[slot];
    if (!u) {
      if (sel?.k === 'hand') run({ t: 'summon', hand: sel.i, slot });
      else if (canMoveHere(slot) && sel?.k === 'unit') run({ t: 'move', slot: sel.slot, to: slot });
      return;
    }
    if (sel?.k === 'skill' && isTarget(ME, slot)) return run({ t: 'skill', slot: sel.slot, target: { kind: 'unit', side: ME, slot } });
    setSel(sel?.k === 'unit' && sel.slot === slot ? null : { k: 'unit', slot });
  };
  const clickFoe = (slot: number | 'face') => {
    if (!myTurn || !sel || !isTarget(FOE, slot)) return;
    const target: Target = slot === 'face' ? { kind: 'face', side: FOE } : { kind: 'unit', side: FOE, slot };
    if (sel.k === 'unit') run({ t: 'attack', slot: sel.slot, target });
    else if (sel.k === 'skill') run({ t: 'skill', slot: sel.slot, target });
  };
  const clickHand = (i: number) => {
    if (!myTurn) return;
    if (sel?.k === 'engrave') return run({ t: 'engrave', hand: i });
    setSel(sel?.k === 'hand' && sel.i === i ? null : { k: 'hand', i });
  };
  const useSkill = (slot: number) => {
    const ts = skillTargets(s, ME, slot);
    if (!ts) return;
    setDetail(null);
    if (!ts.length) run({ t: 'skill', slot });
    else setSel({ k: 'skill', slot });
  };

  // ── 누르기: 짧게 = 고르기, 길게(또는 오른쪽 클릭) = 상세보기, 손패는 끌어서 칸에 놓기
  const pressRef = useRef<{ x: number; y: number; timer: number; long: boolean; drag: boolean; hand?: number } | null>(null);
  const bind = (tap: () => void, open: () => void, hand?: number): HTMLAttributes<HTMLDivElement> => ({
    onPointerDown: (e: RPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      const st = { x: e.clientX, y: e.clientY, timer: 0, long: false, drag: false, hand };
      st.timer = window.setTimeout(() => {
        st.long = true;
        window.getSelection()?.removeAllRanges();
        open();
      }, 450);
      pressRef.current = st;
    },
    onPointerMove: (e: RPointerEvent<HTMLDivElement>) => {
      const st = pressRef.current;
      if (!st) return;
      if (st.drag) {
        setDrag({ i: st.hand!, x: e.clientX, y: e.clientY });
        return;
      }
      if (Math.hypot(e.clientX - st.x, e.clientY - st.y) < 10 || st.long) return;
      window.clearTimeout(st.timer);
      const c = st.hand !== undefined ? me.hand[st.hand] : undefined;
      if (c && myTurn && sel?.k !== 'engrave' && c.cost <= me.energy && me.board.some((u) => !u)) {
        st.drag = true;
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        setSel({ k: 'hand', i: st.hand! });
        setDrag({ i: st.hand!, x: e.clientX, y: e.clientY });
      } else pressRef.current = null;
    },
    onPointerUp: (e: RPointerEvent<HTMLDivElement>) => {
      const st = pressRef.current;
      pressRef.current = null;
      if (!st) return;
      window.clearTimeout(st.timer);
      if (st.drag) {
        setDrag(null);
        const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-myslot]');
        const slot = el ? Number(el.getAttribute('data-myslot')) : -1;
        if (slot >= 0 && !me.board[slot]) run({ t: 'summon', hand: st.hand!, slot });
        return;
      }
      if (!st.long) tap();
    },
    onPointerCancel: () => {
      if (pressRef.current) window.clearTimeout(pressRef.current.timer);
      pressRef.current = null;
      setDrag(null);
    },
    onContextMenu: (e) => {
      e.preventDefault();
      window.getSelection()?.removeAllRanges();
      const st = pressRef.current;
      if (st?.long) return;
      if (st) {
        window.clearTimeout(st.timer);
        st.long = true;
      }
      open();
    },
  });

  const hint = (() => {
    if (s.phase === 'mulligan') return '바꿀 카드를 눌러 고른 뒤 시작하세요';
    if (s.phase === 'over') return s.winner === ME ? '승리!' : s.winner === 'draw' ? '무승부' : '패배';
    if (!myTurn) return s.active === FOE ? '상대 턴…' : '진행 중…';
    if (drag) return '소환할 빈칸에 놓으세요';
    if (sel?.k === 'hand') return me.hand[sel.i].cost > me.energy ? `소환력이 모자라요 (⚡${me.hand[sel.i].cost})` : '소환할 빈칸을 누르세요';
    if (sel?.k === 'unit') return targets.length ? '공격할 대상을 누르세요' : me.board[sel.slot]!.attacksLeft <= 0 ? '이번 턴엔 공격할 수 없어요' : '공격할 수 있는 대상이 없어요';
    if (sel?.k === 'skill') return '필살기 대상을 누르세요';
    if (sel?.k === 'engrave') return '각인할(버릴) 카드를 누르세요. 기세 +2';
    return '카드를 눌러 고르고, 길게 누르면 상세보기';
  })();
  const lastLine = [...log].reverse().find((l) => l.kind !== 'turn');

  const selUnit = sel && (sel.k === 'unit' || sel.k === 'skill') ? me.board[sel.slot] : null;
  const selCard = sel?.k === 'hand' ? me.hand[sel.i] : selUnit?.card;
  const preview = (t: Target) => (sel?.k === 'unit' ? attackDamage(s, ME, sel.slot, t) : null);
  /** 고른 캐릭터가 맞섬 때문에 소환사를 못 치는지 */
  const blocked = myTurn && sel?.k === 'unit' && !!me.board[sel.slot] && me.board[sel.slot]!.attacksLeft > 0 && !me.board[sel.slot]!.stunned && !!foe.board[sel.slot] && !isTarget(FOE, 'face');

  const floatsFor = (uid: string) => (
    <>
      {anim?.floats.get(uid)?.map((f, i) => (
        <span key={anim.key + ':' + i} className={'float ' + f.cls} style={{ animationDelay: `${i * 140}ms`, marginTop: -i * 22 }}>
          {f.text}
        </span>
      ))}
      {anim?.speech?.uid === uid && (
        <span key={'sp' + anim.key} className="sbubble">
          {anim.speech.text}
        </span>
      )}
    </>
  );
  const unitClass = (side: Side, slot: number, uid: string) => {
    const c: string[] = [];
    if (anim?.actor && anim.actor.side === side && anim.actor.slot === slot) c.push(anim.actor.kind === 'attack' ? 'lunge' : 'cast');
    if (anim?.floats.get(uid)?.some((f) => f.cls === 'dmg')) c.push('hit');
    if (anim?.summoned.has(uid)) c.push('summoned');
    return c.join(' ');
  };

  const board = (side: Side) =>
    s.players[side].board.map((u, slot) => {
      const mine = side === ME;
      const tgt = !mine ? isTarget(FOE, slot) : sel?.k === 'skill' && isTarget(ME, slot);
      const ghost = !u ? anim?.ghosts.find((g) => g.side === side && g.slot === slot) : undefined;
      if (ghost)
        return (
          <SummonCardView key={'g' + ghost.unit.uid} card={ghost.unit.card} hero={hero(ghost.unit.card.heroId)} unit={{ ...ghost.unit, hp: 0 }} className="dying" overlay={floatsFor(ghost.unit.uid)} />
        );
      if (!u) {
        const lit = mine && (canSummonHere(slot) || canMoveHere(slot));
        const advised = mine && myTurn && slot === advSlot && (!sel || (sel.k === 'hand' && sel.i === advHand) || (sel.k === 'unit' && sel.slot === advUnit));
        return (
          <div key={slot} data-myslot={mine ? slot : undefined} className={'sslot' + (lit ? ' lit' : '') + (advised ? ' advised' : '')} onClick={() => (mine ? clickMySlot(slot) : undefined)}>
            {lit ? (sel?.k === 'unit' ? '여기로 이동 ⚡1' : '여기에 소환') : advised ? '💡 추천 칸' : ''}
          </div>
        );
      }
      const ready = mine && myTurn && u.attacksLeft > 0 && !u.stunned && attackTargets(s, ME, slot).length > 0;
      const dmg = tgt && !mine ? preview({ kind: 'unit', side: FOE, slot }) : null;
      return (
        <SummonCardView
          key={u.uid}
          card={u.card}
          hero={hero(u.card.heroId)}
          unit={u}
          power={powerOf(s, side, slot)}
          ready={ready}
          selected={mine && sel?.k !== 'hand' && sel !== null && 'slot' in sel && sel.slot === slot}
          targetable={tgt}
          press={bind(() => (mine ? clickMySlot(slot) : clickFoe(slot)), () => setDetail({ k: 'unit', side, slot }))}
          className={unitClass(side, slot, u.uid) + (myTurn && ((mine && slot === advUnit && (!sel || sel.k !== 'hand')) || isAdvTarget(side, slot) || (sel?.k === 'unit' && sel.slot === advUnit && !mine && advTarget?.kind === 'unit' && advTarget.slot === slot)) ? ' advised' : '')}
          style={anim?.actor && anim.actor.side === side && anim.actor.slot === slot ? { ['--dx' as string]: `${anim.actor.dx}%`, ['--dy' as string]: `${anim.actor.dy}%` } : undefined}
          overlay={
            <>
              {floatsFor(u.uid)}
              {dmg !== null && <span className="dmg-preview">⚔{dmg}{dmg >= u.hp ? ' 💀' : ''}</span>}
            </>
          }
        />
      );
    });

  const leaderBar = (side: Side) => {
    const p = s.players[side];
    const faceT = side === FOE && isTarget(FOE, 'face');
    const faceDmg = faceT ? preview({ kind: 'face', side: FOE }) : null;
    return (
      <div className={'sbar' + (faceT ? ' targetable' : '') + (myTurn && side === FOE && advTarget?.kind === 'face' && (!sel || (sel.k === 'unit' && sel.slot === advUnit)) ? ' advised' : '') + (anim?.faceFloats[side].length ? ' hit' : '') + (s.active === side && s.phase === 'play' ? ' active' : '')} onClick={() => side === FOE && clickFoe('face')}>
        <span className="leader">
          {side === ME ? '🧙 나' : `🧙 ${p.name}`} <b className="lhp">❤{Math.max(0, p.hp)}</b>
          {faceDmg !== null && <span className="dmg-preview inline">⚔{faceDmg}</span>}
          {side === FOE && blocked && <span className="lock">🔒 맞섬</span>}
        </span>
        {anim?.faceFloats[side].map((f, i) => (
          <span key={anim.key + ':' + i} className={'float ' + f.cls} style={{ animationDelay: `${i * 120}ms`, marginTop: -i * 18 }}>
            {f.text}
          </span>
        ))}
        <span className="energy" title="소환력">
          ⚡{p.energy}/{p.maxEnergy}
        </span>
        <span className="mom" title="기세">
          ✦{p.momentum}
        </span>
        <span className="muted small" title="손패 · 남은 덱">
          🂠{p.hand.length} · 덱 {p.deck.length}
        </span>
      </div>
    );
  };

  const logView = (
    <div className="slog">
      {log.length ? (
        log.map((l, i) => (
          <div key={i} className={'ll ' + l.kind + (l.side === ME ? ' me' : l.side === FOE ? ' foe' : '')}>
            {l.text}
          </div>
        ))
      ) : (
        <span className="muted">아직 기록이 없어요</span>
      )}
    </div>
  );
  // 기록을 열면 맨 아래(최신)로
  useEffect(() => {
    document.querySelectorAll('.summon-screen .slog').forEach((el) => (el.scrollTop = el.scrollHeight));
  }, [log, showLog]);

  // 상세보기: 지금 상태에서 다시 찾아서 보여 줌
  const detailView = (() => {
    if (!detail) return null;
    if (detail.k === 'hand') {
      const c: SummonCard | undefined = me.hand[detail.i];
      if (!c) return null;
      const canSummon = myTurn && c.cost <= me.energy && me.board.some((u) => !u);
      return (
        <CardDetail card={c} hero={hero(c.heroId)} where="내 손패" onClose={() => setDetail(null)}>
          {myTurn && (
            <button className="primary" disabled={!canSummon} onClick={() => (setSel({ k: 'hand', i: detail.i }), setDetail(null))}>
              소환하기 ⚡{c.cost}
            </button>
          )}
          {myTurn && !me.engraved && (
            <button onClick={() => run({ t: 'engrave', hand: detail.i })}>각인 ✦+2</button>
          )}
        </CardDetail>
      );
    }
    const u = s.players[detail.side].board[detail.slot];
    if (!u) return null;
    const mine = detail.side === ME;
    const canAtk = mine && myTurn && attackTargets(s, ME, detail.slot).length > 0;
    const st = mine && myTurn ? skillTargets(s, ME, detail.slot) : null;
    return (
      <CardDetail card={u.card} hero={hero(u.card.heroId)} unit={u} power={powerOf(s, detail.side, detail.slot)} where={`${mine ? '내' : '상대'} ${detail.slot + 1}번 칸`} onClose={() => setDetail(null)}>
        {mine && myTurn && (
          <>
            <button className="primary" disabled={!canAtk} onClick={() => (setSel({ k: 'unit', slot: detail.slot }), setDetail(null))}>
              ⚔ 공격
            </button>
            <button disabled={!st} onClick={() => useSkill(detail.slot)}>
              {SKILLS[u.card.skill].icon} 필살기 ✦{skillCost(u)}
            </button>
          </>
        )}
      </CardDetail>
    );
  })();

  if (s.phase === 'mulligan') {
    return (
      <div className="summon-screen">
        <h3 className="center-text">처음 손패 바꾸기</h3>
        <p className="muted small center-text">
          {s.first === ME ? '내가 선공이에요 (3장)' : '내가 후공이에요 (4장, 첫 두 턴 소환력 +1)'}. 바꿀 카드를 누르세요. 길게 누르면 상세보기.
        </p>
        <div className="mull">
          {me.hand.map((c, i) => (
            <SummonCardView
              key={c.id + i}
              card={c}
              hero={hero(c.heroId)}
              dim={replace.includes(i)}
              press={bind(() => setReplace((r) => (r.includes(i) ? r.filter((x) => x !== i) : [...r, i])), () => setDetail({ k: 'hand', i }))}
              overlay={replace.includes(i) ? <span className="mull-x">바꿈</span> : null}
            />
          ))}
        </div>
        <button className="primary big" onClick={() => run({ t: 'mulligan', side: ME, replace })}>
          {replace.length ? `${replace.length}장 바꾸고 시작` : '이대로 시작'}
        </button>
        {detailView}
      </div>
    );
  }

  const dragCard = drag ? me.hand[drag.i] : null;

  return (
    <div className="summon-screen">
      <div className="stopbar">
        <button className="ghost" onClick={() => setMenu(true)} aria-label="메뉴">
          ☰
        </button>
        <span className="small muted">
          라운드 {roundOf(s)}
          {roundOf(s) >= SUMMON_RULES.climaxRound ? ' · 🔥클라이맥스' : ''} · {AI_LEVEL_NAME[level]}
        </span>
        <button className={'ghost small hint-btn' + (hintsOn ? ' on' : '')} onClick={() => deckActions.setHints(!hintsOn)} title="초보자 힌트(추천 수) 켜기/끄기">
          💡 {hintsOn ? '힌트 켬' : '힌트 끔'}
        </button>
                <button className="ghost small log-btn" onClick={() => setShowLog(!showLog)}>
          📜 기록
        </button>
      </div>
      <div className="foe-hand" aria-label={`상대 손패 ${foe.hand.length}장`}>
        {foe.hand.map((_, i) => (
          <i key={i} className="cardback" style={{ ['--i' as string]: i - (foe.hand.length - 1) / 2 }} />
        ))}
      </div>
      {leaderBar(FOE)}
      <div className="sboard foe">{board(FOE)}</div>
      <div className={'smid' + (myTurn ? ' mine' : '')} onClick={() => setShowLog(true)}>
        <div>{hint}</div>
        {lastLine && <div className={'slast' + (lastLine.side === ME ? ' me' : lastLine.side === FOE ? ' foe' : '')}>{lastLine.text}</div>}
      </div>
      <div className="sboard me">{board(ME)}</div>
      {leaderBar(ME)}
      {advice && myTurn && !sel && (
        <div className="sadvice" onClick={followAdvice} role="button" title="누르면 추천대로 해요">
          <div>
            💡 <b>추천: {advice.title}</b>
          </div>
          <div className="small muted">{advice.why}</div>
          {advice.warn.map((w) => (
            <div key={w} className="small warn">
              ⚠ {w}
            </div>
          ))}
        </div>
      )}
      <div className="sactions">
        {selUnit && sel && 'slot' in sel ? (
          <div className="sinfo">
            <div className="small">
              <b>{selUnit.card.name}</b> ⚡{selUnit.card.cost} {SUMMON_ROLE_TEXT[selUnit.card.role]}
            </div>
            <div className="small muted">
              {SKILLS[selUnit.card.skill].icon} {SKILLS[selUnit.card.skill].name}: {SUMMON_SKILLS[selUnit.card.skill].text}
            </div>
          </div>
        ) : selCard ? (
          <div className="sinfo">
            <div className="small">
              <b>{selCard.name}</b> ⚡{selCard.cost} ⚔{selCard.atk} ❤{selCard.hp}
              {selCard.swift ? ' 💨신속' : ''} · {SUMMON_ROLE_TEXT[selCard.role]}
            </div>
            <div className="small muted">
              {SKILLS[selCard.skill].icon} {SKILLS[selCard.skill].name}(기세 {SUMMON_SKILLS[selCard.skill].cost}): {SUMMON_SKILLS[selCard.skill].text}
              {selCard.trait ? ` · ✧ ${summonTraitText(selCard.trait)}` : ''}
            </div>
          </div>
        ) : (
          advice && myTurn ? (
            <div className="sinfo small can">
              지금 가능: {advice.can.join(' · ')}
            </div>
          ) : (
            <div className="sinfo small muted">맞은편 칸에 적이 있으면 상대 소환사를 칠 수 없어요(맞섬). 카드를 길게 누르면 상세보기.</div>
          )
        )}
        <div className="sbtns">
          {selUnit && sel && 'slot' in sel && myTurn && (
            <button className={sel.k === 'skill' ? 'on' : ''} disabled={!skillTargets(s, ME, sel.slot)} onClick={() => (sel.k === 'skill' ? setSel({ k: 'unit', slot: sel.slot }) : useSkill(sel.slot))}>
              {SKILLS[selUnit.card.skill].icon} 필살기 ✦{skillCost(selUnit)}
            </button>
          )}
          {advice && myTurn && !sel && adv?.t !== 'end' && (
            <button className="advise-btn" onClick={followAdvice}>
              💡 추천대로
            </button>
          )}
          <button className={sel?.k === 'engrave' ? 'on' : ''} disabled={!myTurn || me.engraved || !me.hand.length} onClick={() => setSel(sel?.k === 'engrave' ? null : { k: 'engrave' })}>
            각인 ✦+2
          </button>
          <button className={'primary' + (myTurn && adv?.t === 'end' && !sel ? ' advised' : '')} disabled={!myTurn} onClick={() => run({ t: 'end' })}>
            턴 끝
          </button>
        </div>
      </div>
      <div className="shand" style={{ ['--n' as string]: Math.max(1, me.hand.length) }}>
        {me.hand.map((c, i) => (
          <SummonCardView
            key={c.id + ':' + i}
            card={c}
            hero={hero(c.heroId)}
            selected={sel?.k === 'hand' && sel.i === i}
            dim={myTurn && sel?.k !== 'engrave' && c.cost > me.energy}
            targetable={sel?.k === 'engrave'}
            className={(anim?.drawn === i ? 'drawn' : '') + (drag?.i === i ? ' dragging' : '') + (myTurn && !sel && i === advHand ? ' advised' : '')}
            press={bind(() => clickHand(i), () => setDetail({ k: 'hand', i }), i)}
          />
        ))}
        {!me.hand.length && <span className="muted small">손패가 없어요</span>}
      </div>
      {dragCard && drag && (
        <div className="drag-ghost" style={{ left: drag.x, top: drag.y }}>
          <SummonCardView card={dragCard} hero={hero(dragCard.heroId)} />
        </div>
      )}
      {anim?.banner && (
        <div className="turn-banner" key={anim.key}>
          {anim.banner}
        </div>
      )}
      <aside className="slog-side">
        <h4>📜 대전 기록</h4>
        {logView}
      </aside>
      {showLog && (
        <div className="modal-bg" onClick={() => setShowLog(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="modal-title">📜 대전 기록</h3>
            <p className="small muted">파란 줄은 나, 빨간 줄은 상대의 행동이에요.</p>
            {logView}
            <button onClick={() => setShowLog(false)}>닫기</button>
          </div>
        </div>
      )}
      {detailView}
      {guide !== null && (
        <div className="modal-bg">
          <div className="modal guide">
            <div className="small muted">
              첫 대전 안내 {guide + 1}/{TUTORIAL.length}
            </div>
            <h3 className="modal-title">{TUTORIAL[guide].title}</h3>
            <p>{TUTORIAL[guide].text}</p>
            <div className="row">
              <button
                className="ghost"
                onClick={() => {
                  setGuide(null);
                  onTutorialDone();
                }}
              >
                건너뛰기
              </button>
              <span className="grow" />
              <button
                className="primary"
                onClick={() => {
                  if (guide + 1 < TUTORIAL.length) setGuide(guide + 1);
                  else {
                    setGuide(null);
                    onTutorialDone();
                  }
                }}
              >
                {guide + 1 < TUTORIAL.length ? '다음' : '시작!'}
              </button>
            </div>
          </div>
        </div>
      )}
      {menu && (
        <div className="modal-bg" onClick={() => setMenu(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="modal-title">소환 대전</h3>
            <div className="menu-list">
              <button onClick={() => setMenu(false)}>계속하기</button>
              <button onClick={() => (setMenu(false), setGuide(0))}>도움말 다시 보기</button>
              <button onClick={() => (setMenu(false), setShowLog(true))}>📜 대전 기록</button>
              <button onClick={() => onExit(true)}>나중에 이어하기(저장하고 나가기)</button>
              <button onClick={() => (clearSummonSave(), onRematch())}>새 판 시작</button>
              <button className="danger" onClick={() => (clearSummonSave(), onExit(false))}>
                그만두고 나가기
              </button>
            </div>
          </div>
        </div>
      )}
      {s.phase === 'over' && !showLog && (
        <div className="modal-bg">
          <div className="modal center-text">
            <h2>{s.winner === ME ? '🏆 승리!' : s.winner === 'draw' ? '무승부' : '패배…'}</h2>
            <p className="muted">
              {roundOf(s)}라운드 · 내 소환사 ❤{Math.max(0, me.hp)} · 상대 ❤{Math.max(0, foe.hp)}
            </p>
            <div className="row center-row">
              <button onClick={() => setShowLog(true)}>📜 기록 보기</button>
              <button onClick={() => onExit(false)}>나가기</button>
              <button className="primary" onClick={onRematch}>
                다시 하기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
