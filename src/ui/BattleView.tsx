// SPDX-License-Identifier: AGPL-3.0-or-later
// 대전 화면: 스크롤 없이 한 화면. 명령 고르기 → 동시 공개 → 해결 연출. 자세한 정보는 팝업으로 띄웁니다.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { AI_LEVELS, chooseOrders, type AiLevel } from '../game/ai';
import { alive, legalOrders, powOf, resolveRound, RULES, skillCost, validateOrders, type BattleEvent, type BattleState, type Order, type Orders, type RoundReport, type Side, type Unit } from '../game/battle';
import { ELEMENT_INFO, ROLE_INFO } from '../game/hero';
import { battleHints } from '../game/hints';
import { previewRound, previewStrike, threatMap, type StrikePreview } from '../game/predict';
import { SKILLS } from '../game/skills';
import { traitText } from '../game/traits';
import { HeroCard } from './HeroCard';
import { fxOf, type LineCtx, type Shot } from './battleFx';
import { pickLine } from '../game/lines';
import { StatShape } from './HeroDetail';

const SLOT_NAME = ['왼쪽', '가운데', '오른쪽'];
const HINT_KEY = 'artforge.hints.v1';
const TUTORIAL_KEY = 'artforge.tutorial.v1';
const LINES_KEY = 'artforge.lines.v1';

type Mode = { kind: 'idle' } | { kind: 'target'; order: 'attack' | 'guard' | 'skill'; slot: number };
type Popup = null | { kind: 'menu' } | { kind: 'log' } | { kind: 'hints' } | { kind: 'unit'; uid: string } | { kind: 'tutorial' } | { kind: 'help' };

function allUnits(s: BattleState): Map<string, { unit: Unit; side: Side }> {
  const m = new Map<string, { unit: Unit; side: Side }>();
  s.sides.forEach((sd, side) => {
    for (const u of [...sd.stage, sd.bench, ...sd.fallen]) if (u) m.set(u.uid, { unit: u, side: side as Side });
  });
  return m;
}

export function describeEvent(e: BattleEvent, name: (uid: string) => string, sideName: (s: Side) => string): string {
  switch (e.t) {
    case 'swap':
      return `${sideName(e.side)}: ${name(e.out)} ↔ ${name(e.in)} 교대`;
    case 'entry':
      return `${name(e.uid)} 등장기(${ROLE_INFO[e.role].name})`;
    case 'guard':
      return `${name(e.uid)}이(가) ${e.uid === e.target ? '자신을' : name(e.target) + '을(를)'} ${e.half ? '지친 채 막음(절반)' : '막음'}`;
    case 'focus':
      return `${name(e.uid)} 집중 · 기세 +${e.gain}`;
    case 'skill':
      return `${name(e.uid)}의 ${SKILLS[e.skill].icon} ${SKILLS[e.skill].name}${e.target ? ` → ${name(e.target)}` : ''}`;
    case 'hit':
      if (e.reflected) return `${name(e.to.uid)}이(가) 반사! ${name(e.from.uid)} -${e.amount}`;
      if (e.blocked === 'full') return `${name(e.from.uid)} → ${name(e.to.uid)} 막힘!`;
      return `${name(e.from.uid)} → ${name(e.to.uid)} -${e.amount}${e.blocked === 'half' ? ' (절반 막힘)' : ''}`;
    case 'counter':
      return `${name(e.from.uid)}의 반격 → ${name(e.to.uid)} -${e.amount}`;
    case 'damage':
      return `${e.source}: ${name(e.to.uid)} -${e.amount}`;
    case 'heal':
      return `${name(e.uid)} HP +${e.amount}`;
    case 'awaken':
      return `${name(e.uid)} 각성! POW +1, 필살기 -1`;
    case 'idle':
      return `${name(e.uid)} ${e.reason === 'bound' ? '속박되어 행동 불가' : e.reason === 'ko' ? '쓰러져 행동 못 함' : '무대를 떠나 행동 못 함'}`;
    case 'push':
      return `${name(e.out)} 밀려나고 ${name(e.in)} 들어옴`;
    case 'revive':
      return `${name(e.uid)} 재기! 대기석으로`;
    case 'steal':
      return `${sideName(e.side)} 기세 ${e.amount} 탈취`;
    case 'ko':
      return `${name(e.uid)} 쓰러짐`;
    case 'enter':
      return `${name(e.uid)} ${SLOT_NAME[e.slot]} 무대로`;
    case 'rest':
      return `${name(e.uid)} 대기석에서 HP +${e.amount}`;
    case 'trait':
      return `${name(e.uid)}의 특성: ${e.text}`;
  }
}

function orderLabel(o: Order | null | undefined, unit: Unit | null, selfSlot: number): string {
  if (!o) return '';
  switch (o.kind) {
    case 'attack':
      return `⚔ ${SLOT_NAME[o.target]}`;
    case 'guard':
      return o.target === selfSlot ? '🛡 자신' : `🛡 ${SLOT_NAME[o.target]}`;
    case 'focus':
      return '✦ 집중';
    case 'skill': {
      const sk = unit ? SKILLS[unit.hero.skill] : null;
      return `${sk?.icon ?? '★'} ${sk?.name ?? ''}`;
    }
    case 'swap':
      return '↔ 교대';
    case 'rest':
      return '⛓ 쉼';
  }
}

/** 이벤트를 step개까지 적용한 HP(연출용) */
function hpAfter(report: RoundReport | null, step: number, base: Map<string, { unit: Unit }>): Map<string, number> {
  const hp = new Map<string, number>();
  for (const [uid, { unit }] of base) hp.set(uid, unit.hp);
  if (!report) return hp;
  const dmg = (uid: string, n: number) => hp.set(uid, Math.max(0, (hp.get(uid) ?? 0) - n));
  for (const e of report.events.slice(0, step)) {
    if (e.t === 'hit') dmg(e.reflected ? e.from.uid : e.to.uid, e.amount);
    if (e.t === 'counter' || e.t === 'damage') dmg(e.to.uid, e.amount);
    if (e.t === 'heal' || e.t === 'rest') hp.set(e.uid, (hp.get(e.uid) ?? 0) + e.amount);
    if (e.t === 'revive') hp.set(e.uid, RULES.reviveHp);
  }
  return hp;
}

function strikeText(p: StrikePreview | null, targetName?: string): string {
  if (!p) return '';
  let s = `${targetName ? targetName + ' ' : ''}예상 -${p.damage}`;
  if (p.kills) s += ' 처치!';
  if (p.guarded) s += ` · 막히면 -${p.guarded.damage}${p.guarded.counter ? `, 반격 -${p.guarded.counter}` : ''}`;
  return s;
}

function Modal({ children, onClose, title }: { children: ReactNode; onClose: () => void; title?: string }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        {title && <h3 className="modal-title">{title}</h3>}
        {children}
        <div className="row end">
          <button onClick={onClose}>닫기</button>
        </div>
      </div>
    </div>
  );
}

/** 속박된 캐릭터는 쉬기만 할 수 있으니 미리 '쉬기'를 넣어 둬요 */
const baseOrders = (s: BattleState): Orders => s.sides[0].stage.map((u) => (alive(u) && u.bound ? ({ kind: 'rest' } as Order) : null)) as Orders;

interface Props {
  initial: BattleState;
  level: AiLevel;
  onExit: () => void;
  onRematch: () => void;
  /** 라운드가 끝날 때마다 새 상태를 알려 줘요(저장용) */
  onProgress?: (s: BattleState) => void;
  /** 값이 바뀌면 메뉴를 열어요(뒤로가기) */
  menuSignal?: number;
}

export function BattleView({ initial, level, onExit, onRematch, onProgress, menuSignal }: Props) {
  const [state, setState] = useState(initial);
  const [orders, setOrders] = useState<Orders>(() => baseOrders(initial));
  const [selected, setSelected] = useState(0);
  const [mode, setMode] = useState<Mode>({ kind: 'idle' });
  const [play, setPlay] = useState<{ before: BattleState; after: BattleState; report: RoundReport; step: number } | null>(null);
  const [popup, setPopup] = useState<Popup>(() => (localStorage.getItem(TUTORIAL_KEY) ? null : { kind: 'tutorial' }));
  const [hintsOn, setHintsOn] = useState(() => localStorage.getItem(HINT_KEY) !== '0');
  const [linesOn, setLinesOn] = useState(() => localStorage.getItem(LINES_KEY) !== '0');
  // 대전 시작 인사(첫 라운드에 한 번)
  const [intro, setIntro] = useState(() => initial.round === 1 && initial.reports.length === 0);
  useEffect(() => {
    if (!intro) return;
    const t = setTimeout(() => setIntro(false), 2600);
    return () => clearTimeout(t);
  }, [intro]);
  const fxDur = useRef(700);
  const [hintIdx, setHintIdx] = useState(0);
  const [hideResult, setHideResult] = useState(false);
  const lastMenuSignal = useRef(menuSignal);
  useEffect(() => {
    if (menuSignal === lastMenuSignal.current) return;
    lastMenuSignal.current = menuSignal;
    setPopup((p) => (p?.kind === 'menu' ? null : { kind: 'menu' }));
  }, [menuSignal]);
  const seed = useRef(Math.floor(Math.random() * 1e9));
  // 명령 패널 높이를 가장 컸던 값으로 고정해서, 명령 공개·결과 화면에서도 카드 크기가 변하지 않게 한다.
  const panelRef = useRef<HTMLDivElement>(null);
  const [panelH, setPanelH] = useState(0);
  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const h = el.offsetHeight;
      setPanelH((prev) => (h > prev ? h : prev));
    });
    ro.observe(el);
    const reset = () => setPanelH(0);
    window.addEventListener('resize', reset);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', reset);
    };
  }, []);

  // 대전 중에는 위 메뉴를 숨기고 한 화면으로
  useEffect(() => {
    document.body.classList.add('in-battle');
    return () => document.body.classList.remove('in-battle');
  }, []);

  const me = state.sides[0];
  const foe = state.sides[1];
  const shown = play ? play.before : state;
  const units = useMemo(() => allUnits(play ? play.after : state), [play, state]);
  const beforeUnits = useMemo(() => allUnits(shown), [shown]);
  const hp = useMemo(() => hpAfter(play?.report ?? null, play?.step ?? 0, beforeUnits), [play, beforeUnits]);
  const name = (uid: string) => units.get(uid)?.unit.hero.name ?? beforeUnits.get(uid)?.unit.hero.name ?? '?';
  const sideName = (s: Side) => state.sides[s].name;
  const commanding = !play && state.winner === null;

  // 예상치
  const roundPreview = useMemo(() => (commanding ? previewRound(state, 0, orders) : null), [commanding, state, orders]);
  const threat = useMemo(() => (commanding ? threatMap(state, 0) : new Map<string, number>()), [commanding, state]);
  const hints = useMemo(() => (commanding && hintsOn ? battleHints(state, 0) : []), [commanding, hintsOn, state]);
  useEffect(() => setHintIdx(0), [state.round]);

  useEffect(() => {
    if (!commanding) return;
    const first = me.stage.findIndex((u, i) => alive(u) && !orders[i]);
    if (first >= 0 && (orders[selected] || !alive(me.stage[selected]))) setSelected(first);
  }, [orders, commanding, me.stage, selected]);

  // 연출 진행
  useEffect(() => {
    if (!play) return;
    if (play.step >= play.report.events.length) {
      const t = setTimeout(() => {
        setState(play.after);
        setPlay(null);
        setOrders(baseOrders(play.after));
        setMode({ kind: 'idle' });
      }, 500);
      return () => clearTimeout(t);
    }
    const wait = play.step === 0 ? 900 : fxDur.current;
    const t = setTimeout(() => setPlay({ ...play, step: play.step + 1 }), wait);
    return () => clearTimeout(t);
  }, [play]);

  const spend = me.stage.reduce((t, u, i) => t + (alive(u) && orders[i]?.kind === 'skill' ? skillCost(u) : 0), 0);
  const error = validateOrders(state, 0, orders);
  const legal = (slot: number) => legalOrders(state, 0, slot);

  const setOrder = (slot: number, o: Order) => {
    const next = [...orders];
    next[slot] = o;
    setOrders(next);
    setMode({ kind: 'idle' });
    const after = me.stage.findIndex((u, i) => i !== slot && alive(u) && !next[i]);
    if (after >= 0) setSelected(after);
  };

  const pick = (kind: Order['kind']) => {
    const slot = selected;
    const options = legal(slot).filter((o) => o.kind === kind);
    if (!options.length) return;
    if (kind === 'focus' || kind === 'swap' || kind === 'rest') return setOrder(slot, options[0]);
    if (kind === 'skill' && options.length === 1 && (options[0] as { target?: number }).target === undefined) return setOrder(slot, options[0]);
    setMode({ kind: 'target', order: kind as 'attack' | 'guard' | 'skill', slot });
  };

  const targetOrder = (side: Side, i: number): Order | null => {
    if (mode.kind !== 'target') return null;
    const sk = alive(me.stage[mode.slot]) ? SKILLS[me.stage[mode.slot]!.hero.skill] : null;
    const onFoe = mode.order === 'attack' || (mode.order === 'skill' && sk?.target === 'enemy');
    if ((side === 1) !== onFoe) return null;
    return legal(mode.slot).find((o) => o.kind === mode.order && (o as { target?: number }).target === i) ?? null;
  };

  const tapCard = (side: Side, i: number) => {
    if (!commanding) {
      const u = shown.sides[side].stage[i];
      if (u) setPopup({ kind: 'unit', uid: u.uid });
      return;
    }
    const o = targetOrder(side, i);
    if (o) return setOrder((mode as { slot: number }).slot, o);
    const u = state.sides[side].stage[i];
    if (!u) return;
    if (side === 0 && alive(u) && (i !== selected || mode.kind === 'target')) {
      setSelected(i);
      setMode({ kind: 'idle' });
      return;
    }
    setPopup({ kind: 'unit', uid: u.uid });
  };

  const confirm = () => {
    if (error) return;
    const ai = chooseOrders(state, 1, level, seed.current++);
    const { state: after, report } = resolveRound(state, orders, ai);
    onProgress?.(after);
    setPlay({ before: state, after, report, step: 0 });
    setPopup(null);
  };

  const sel = me.stage[selected];
  const selLegal = alive(sel) ? legal(selected) : [];
  const can = (k: Order['kind']) => selLegal.some((o) => o.kind === k);
  const sk = alive(sel) ? SKILLS[sel.hero.skill] : null;
  const selOrder = orders[selected];

  // 선택한 캐릭터의 명령 예상 한 줄
  const selPreview = (() => {
    if (!commanding || !alive(sel)) return '';
    if (mode.kind === 'target') {
      if (mode.order === 'guard') return '지켜 줄 아군(자신 또는 이웃)을 누르세요. 첫 공격을 0으로 만들고 반격해요.';
      return '대상을 누르세요. 카드 위 숫자가 예상 피해예요.';
    }
    if (!selOrder) return `${sel.hero.name}에게 내릴 명령을 고르세요.`;
    if (selOrder.kind === 'attack' || selOrder.kind === 'skill') {
      const p = previewStrike(state, 0, selected, selOrder);
      const tn = p?.targetUid ? name(p.targetUid) : undefined;
      if (selOrder.kind === 'skill' && (!p || (!p.damage && !p.guarded))) return `${sk?.icon} ${sk?.name}: ${sk?.text}`;
      return `${selOrder.kind === 'skill' ? `${sk?.icon} ${sk?.name}` : '⚔'} → ${strikeText(p, tn)}`;
    }
    if (selOrder.kind === 'guard') {
      const t = me.stage[selOrder.target];
      return `🛡 ${t?.hero.name}의 첫 피해 ${sel.guardStreak > 0 ? '절반' : '0'}, 공격자에게 반격 -${sel.hero.role === 'guardian' ? sel.hero.pow + (sel.awakened ? 1 : 0) : 1}`;
    }
    if (selOrder.kind === 'focus') return `✦ 기세 +${RULES.focusMomentum + (sel.hero.role === 'tactician' ? 1 : 0)}, 다음 공격 +${RULES.focusCharge}(공격할 때까지 유지)${threat.get(sel.uid) ? `. 돌격에게 맞으면 +2 더 아파요` : ''}`;
    if (selOrder.kind === 'swap' && me.bench) return `↔ ${me.bench.hero.name} 등장: ${ROLE_INFO[me.bench.hero.role].entry}`;
    return '';
  })();

  // 연출 중인 이벤트
  const event = play && play.step > 0 ? play.report.events[play.step - 1] : null;
  const active = new Set<string>();
  if (event) {
    if ('uid' in event) active.add(event.uid);
    if ('from' in event) active.add(event.from.uid);
    if ('to' in event) active.add(event.to.uid);
  }
  const floatFor = (uid: string) => {
    if (!event) return null;
    if (event.t === 'hit' && (event.reflected ? event.from.uid : event.to.uid) === uid) return event.blocked === 'full' ? <span className="float block">막힘</span> : <span className="float dmg">-{event.amount}</span>;
    if ((event.t === 'counter' || event.t === 'damage') && event.to.uid === uid) return <span className="float dmg">-{event.amount}</span>;
    if ((event.t === 'heal' || event.t === 'rest') && event.uid === uid) return <span className="float heal">+{event.amount}</span>;
    if (event.t === 'awaken' && event.uid === uid) return <span className="float awake">각성!</span>;
    if (event.t === 'trait' && event.uid === uid) return <span className="float awake">✧ {event.text}</span>;
    if (event.t === 'ko' && event.uid === uid) return <span className="float ko">쓰러짐</span>;
    return null;
  };

  // 연출: 카드 움직임과 화면 위 효과
  const colorOf = (uid: string) => {
    const f = beforeUnits.get(uid) ?? units.get(uid);
    return f ? ELEMENT_INFO[f.unit.hero.element].color : '#fff';
  };
  const lineCtx: LineCtx | null =
    linesOn && play
      ? {
          hero: (uid) => (beforeUnits.get(uid) ?? units.get(uid))?.unit.hero,
          hp: (uid) => {
            const f = beforeUnits.get(uid);
            const after = hpAfter(play.report, play.step, beforeUnits).get(uid);
            return f && after !== undefined ? { hp: after, max: f.unit.maxHp } : undefined;
          },
          ally: (uid) => {
            const f = beforeUnits.get(uid);
            if (!f) return undefined;
            const now = hpAfter(play.report, play.step, beforeUnits);
            return shown.sides[f.side].stage.find((u) => u && u.uid !== uid && (now.get(u.uid) ?? 0) > 0)?.uid;
          },
          round: shown.round,
        }
      : null;
  const fx = play && play.step > 0 ? fxOf(play.report.events, play.step - 1, colorOf, lineCtx) : null;
  fxDur.current = fx?.dur ?? 700;
  // 대전 시작 인사: 양쪽 가운데 캐릭터
  const introShots: Shot[] =
    intro && linesOn && !play
      ? ([0, 1] as Side[]).flatMap((sd, k) => {
          const u = state.sides[sd].stage[1] ?? state.sides[sd].stage.find((x) => x);
          return u ? [{ kind: 'say' as const, from: u.uid, text: pickLine(u.hero, 'start', `start:${state.rng}`), delay: k * 700 }] : [];
        })
      : [];
  const fxStep = play?.step ?? 0;
  const fxClass = (uid: string) => {
    if (!fx) return '';
    const c = fx.cards.get(uid);
    if (c) return c.cls;
    return active.has(uid) ? '' : 'fx-bystander';
  };
  const battleRef = useRef<HTMLDivElement>(null);
  const [shotPos, setShotPos] = useState<{ key: string; shot: Shot; x: number; y: number; tx: number; ty: number; ang: number; len: number }[]>([]);
  useLayoutEffect(() => {
    const root = battleRef.current;
    const shots = fx ? fx.shots : introShots;
    if (!root || !shots.length) {
      setShotPos([]);
      return;
    }
    const box = root.getBoundingClientRect();
    const center = (key: string) => {
      const el = root.querySelector(key.startsWith('bar') ? `[data-bar="${key.slice(3)}"] .pips` : `[data-uid="${key}"]`);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2, top: r.top - box.top, bottom: r.bottom - box.top };
    };
    for (const [uid, c] of fx?.cards ?? []) {
      const el = root.querySelector<HTMLElement>(`[data-fx="${uid}"]`);
      if (!el) continue;
      const a = center(uid);
      const b = c.aim ? center(c.aim) : null;
      el.style.setProperty('--dx', a && b ? `${((b.x - a.x) * (c.amp ?? 0.4)).toFixed(1)}px` : '0px');
      el.style.setProperty('--dy', a && b ? `${((b.y - a.y) * (c.amp ?? 0.4)).toFixed(1)}px` : '0px');
    }
    const out: typeof shotPos = [];
    shots.forEach((shot, i) => {
      const a = center(shot.from);
      if (!a) return;
      if (shot.kind === 'say') {
        // 말풍선: 카드 위쪽에(위 줄 카드는 카드 안쪽 위에), 화면 밖으로 안 나가게
        const half = Math.min(110, box.width / 2 - 8);
        const x = Math.max(half + 6, Math.min(box.width - half - 6, a.x));
        const y = a.top < 70 ? a.top + 34 : a.top + 6;
        out.push({ key: `${fxStep}-${intro ? 'i' : ''}${i}`, shot, x, y, tx: a.x - x, ty: 0, ang: 0, len: 0 });
        return;
      }
      const b = shot.to ? center(shot.to) : null;
      const dx = b ? b.x - a.x : 0;
      const dy = b ? b.y - a.y : 0;
      out.push({ key: `${fxStep}-${i}`, shot, x: a.x, y: a.y, tx: dx, ty: dy, ang: (Math.atan2(dy, dx) * 180) / Math.PI, len: Math.hypot(dx, dy) });
    });
    setShotPos(out);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fxStep, play?.report, intro, linesOn]);

  const fxLayer = (
    <div className="fx-layer" aria-hidden>
      {shotPos.map(({ key, shot, x, y, tx, ty, ang, len }) => {
        const st = { left: x, top: y, '--tx': `${tx}px`, '--ty': `${ty}px`, '--ang': `${ang}deg`, '--len': `${len}px`, '--c': shot.color ?? '#fff', animationDelay: `${shot.delay ?? 0}ms` } as CSSProperties;
        if (shot.kind === 'slash') {
          // 대상 위에 긋는 베기 자국(공격 방향으로)
          return (
            <div key={key} className={`fx-slash ${shot.big ? 'big' : ''}`} style={{ ...st, left: x + tx, top: y + ty }}>
              <i />
              <i />
            </div>
          );
        }
        if (shot.kind === 'beam') return <div key={key} className="fx-beam" style={st} />;
        if (shot.kind === 'say')
          return (
            <div key={key} className={`fx-say ${beforeUnits.get(shot.from)?.side === 1 || units.get(shot.from)?.side === 1 ? 'foe' : 'mine'}`} style={st}>
              <span>{shot.text}</span>
            </div>
          );
        return (
          <div key={key} className={`fx-${shot.kind} ${shot.big ? 'big' : ''}`} style={st}>
            <span>{shot.icon}</span>
          </div>
        );
      })}
    </div>
  );

  const viewUnit = (u: Unit | null): Unit | null => (u ? { ...u, hp: hp.get(u.uid) ?? u.hp } : null);
  const revealed = play ? play.report.orders : null;

  const renderSide = (side: Side) => {
    const sd = shown.sides[side];
    return (
      <div className={`stage side${side}`}>
        {sd.stage.map((u, i) => {
          if (!u) return <div key={i} className="slot empty">비었음</div>;
          const vu = viewUnit(u)!;
          const order = side === 0 ? (revealed ? revealed[0][i] : orders[i]) : revealed ? revealed[1][i] : null;
          const label = orderLabel(order, u, i);
          // 예상치 표시
          let pred: ReactNode = null;
          let ghost: number | undefined;
          if (commanding) {
            const to = targetOrder(side, i);
            if (to && mode.kind === 'target' && mode.order !== 'guard') {
              const p = previewStrike(state, 0, mode.slot, to);
              if (p && (p.damage || p.guarded)) pred = <span className={`pred ${p.kills ? 'kill' : ''}`}>-{p.damage}{p.kills ? ' 처치' : ''}</span>;
            } else if (side === 1 && roundPreview) {
              const after = roundPreview.hp.get(u.uid) ?? u.hp;
              if (after < u.hp) {
                ghost = after;
                pred = <span className={`pred ${after <= 0 ? 'kill' : ''}`}>예상 -{u.hp - after}{after <= 0 ? ' 처치' : ''}</span>;
              }
            } else if (side === 0 && hintsOn) {
              const t = threat.get(u.uid) ?? 0;
              if (t > 0) pred = <span className={`pred threat ${t >= u.hp ? 'kill' : ''}`}>⚠{t}</span>;
            }
          }
          return (
            <div key={u.uid} className="slot" data-uid={u.uid}>
              <div key={fx?.cards.has(u.uid) ? `${u.uid}:${fxStep}` : u.uid} className={`fx ${fxClass(u.uid)}`} data-fx={u.uid}>
              <HeroCard
                hero={u.hero}
                unit={vu}
                size="md"
                selected={commanding && side === 0 && i === selected}
                targetable={!!targetOrder(side, i)}
                dim={vu.hp <= 0}
                ghostHp={ghost}
                className={active.has(u.uid) ? 'active' : ''}
                onClick={() => tapCard(side, i)}
                badge={label ? <span className={`order ${order?.kind}`}>{label}</span> : null}
                corner={pred}
                overlay={floatFor(u.uid)}
              />
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const pips = (n: number, planned = 0, after?: number) => (
    <span className="pips" title={`기세 ${n}/${RULES.maxMomentum}`}>
      {Array.from({ length: RULES.maxMomentum }, (_, i) => (
        <i key={i} className={i < n - planned ? 'on' : i < n ? 'spent' : after !== undefined && i < after ? 'gain' : ''} />
      ))}
    </span>
  );

  const benchChip = (side: Side) => {
    const b = shown.sides[side].bench;
    if (!b) return <span className="bench-chip muted">대기석 없음</span>;
    const vb = viewUnit(b)!;
    return (
      <button key={fx?.cards.has(b.uid) ? `${b.uid}:${fxStep}` : b.uid} data-uid={b.uid} data-fx={b.uid} className={`bench-chip ${active.has(b.uid) ? 'active' : ''} ${fx?.cards.has(b.uid) ? fx.cards.get(b.uid)!.cls : ''}`} onClick={() => setPopup({ kind: 'unit', uid: b.uid })}>
        {b.hero.art.kind === 'emoji' ? b.hero.art.emoji : <img src={b.hero.art.url} alt="" />} {b.hero.name} <b>❤{vb.hp}</b>
        {floatFor(b.uid)}
      </button>
    );
  };

  // 끝난 뒤 한마디: 양쪽에서 HP가 가장 많이 남은 캐릭터
  const endLines = (() => {
    if (state.winner === null) return [];
    return ([0, 1] as Side[]).flatMap((sd) => {
      const pool = [...state.sides[sd].stage, state.sides[sd].bench].filter((u): u is Unit => !!u && u.hp > 0);
      const u = pool.sort((a, b) => b.hp - a.hp)[0] ?? state.sides[sd].fallen.at(-1);
      if (!u) return [];
      const win = state.winner === sd || (state.winner === 'draw' && sd === 0);
      return [{ uid: u.uid, name: u.hero.name, text: pickLine(u.hero, win ? 'victory' : 'defeat', `end:${state.rng}`) }];
    });
  })();
  const climax = shown.round >= RULES.climaxRound;
  const over = state.winner !== null && !play;
  const hint = hints[hintIdx % Math.max(1, hints.length)];

  // 팝업: 캐릭터 정보
  const unitPopup = (() => {
    if (popup?.kind !== 'unit') return null;
    const found = units.get(popup.uid) ?? beforeUnits.get(popup.uid);
    if (!found) return null;
    const { unit: u, side } = found;
    const h = u.hero;
    const role = ROLE_INFO[h.role];
    const s = SKILLS[h.skill];
    return (
      <Modal onClose={() => setPopup(null)}>
        <div className="detail-top">
          <HeroCard hero={h} unit={u} size="lg" />
          <div className="detail-info">
            <h3>
              {h.name} <span className="muted small">{side === 0 ? '내 캐릭터' : '상대'}</span>
            </h3>
            <p>
              ❤ {u.hp}/{u.maxHp} · ⚔ {powOf(u)} · 💨 {h.spd}{u.shield ? ` · 🛡 보호막 ${u.shield}` : ''}
            </p>
            <StatShape hero={h} />
            <p>
              {role.icon} <b>{role.name}</b>: {role.passive}
              <br />
              <span className="muted">등장기: {role.entry}</span>
            </p>
            <p>
              {s.icon} <b>{s.name}</b> (기세 {skillCost(u)}): {s.text}
            </p>
            {h.trait && (
              <p>
                ✧ <b>특성</b>: {traitText(h.trait)}
              </p>
            )}
            <p className="small">
              {ELEMENT_INFO[h.element].icon} {ELEMENT_INFO[h.element].name}
              {h.tags.length > 0 && <span className="muted"> · 인연: {h.tags.join(', ')}</span>}
            </p>
            <p className="small muted">
              {[u.charged && `✦ 집중: 다음 공격 +${RULES.focusCharge}`, u.awakened && '🔆 각성', u.bound && '⛓ 속박: 이번 라운드 행동 불가', u.guardStreak > 0 && '💤 지침: 다음 막기는 절반'].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>
      </Modal>
    );
  })();

  return (
    <div className={`battle ${play && play.step > 0 ? 'playing' : ''}`} ref={battleRef}>
      {fxLayer}
      <div className="bar foe" data-bar="1">
        <button className="icon" onClick={() => setPopup({ kind: 'menu' })} aria-label="메뉴">
          ☰
        </button>
        <b className="bar-name">{foe.name}</b>
        {pips(shown.sides[1].momentum)}
        <span className="ko" title="상대가 쓰러뜨린 내 캐릭터">
          💀{shown.sides[0].ko}/{RULES.koToWin}
        </span>
        {benchChip(1)}
      </div>
      {renderSide(1)}
      <div className={`midline ${climax ? 'climax' : ''}`}>
        {play ? (
          <span key={fxStep} className={`event caption ${event ? `ev-${event.t}` : 'ev-reveal'}`}>{event ? describeEvent(event, name, sideName) : '⚡ 명령 공개!'}</span>
        ) : over ? (
          <span className="event">{state.winner === 0 ? '🎉 승리!' : state.winner === 1 ? '패배…' : '무승부'}</span>
        ) : (
          <span>
            라운드 {state.round}/{RULES.maxRounds}
            {climax ? ' · 🔥 클라이맥스 +1' : state.round === RULES.climaxRound - 1 ? ' · 다음부터 클라이맥스' : ''}
          </span>
        )}
      </div>
      {renderSide(0)}
      <div className="bar me" data-bar="0">
        <b className="bar-name">나</b>
        {pips(shown.sides[0].momentum, commanding ? spend : 0, commanding && roundPreview ? roundPreview.momentum[0] : undefined)}
        <span className="ko" title="내가 쓰러뜨린 상대 캐릭터">
          🏆{shown.sides[1].ko}/{RULES.koToWin}
        </span>
        {benchChip(0)}
      </div>

      <div className="panel command" ref={panelRef} style={panelH ? { minHeight: panelH } : undefined}>
        {play ? (
          <>
            <div className="playlog">
              {play.report.events.slice(Math.max(0, play.step - 6), play.step).map((e, i) => (
                <div key={i}>{describeEvent(e, name, sideName)}</div>
              ))}
            </div>
            <div className="row tight">
              <button onClick={() => setPlay({ ...play, step: play.report.events.length })}>건너뛰기 ⏭</button>
            </div>
          </>
        ) : over ? (
          <div className="row tight center-row">
            <button className="primary" onClick={onRematch}>
              다시 하기
            </button>
            <button onClick={onExit}>나가기</button>
            <button onClick={() => setPopup({ kind: 'log' })}>기록</button>
          </div>
        ) : (
          <>
            {hintsOn && hint && (
              <button className="hint-bar" onClick={() => setPopup({ kind: 'hints' })}>
                <span>
                  {hint.icon} {hint.text}
                </span>
                {hints.length > 1 && (
                  <span
                    className="hint-next"
                    onClick={(e) => {
                      e.stopPropagation();
                      setHintIdx((i) => i + 1);
                    }}
                  >
                    ▶
                  </span>
                )}
              </button>
            )}
            <div className="cmd-head">
              {alive(sel) ? (
                <>
                  <b>{sel.hero.name}</b> <span className="muted">({SLOT_NAME[selected]})</span>{' '}
                  <button className="icon small" onClick={() => setPopup({ kind: 'unit', uid: sel.uid })} aria-label="캐릭터 정보">
                    ⓘ
                  </button>
                </>
              ) : (
                <span className="muted">캐릭터를 누르세요</span>
              )}
              <button className="icon small" onClick={() => setPopup({ kind: 'help' })} aria-label="명령 설명">
                ?
              </button>
            </div>
            {alive(sel) && (
              <div className="cmds">
                <button className={mode.kind === 'target' && mode.order === 'attack' ? 'on' : selOrder?.kind === 'attack' ? 'set' : ''} disabled={!can('attack')} onClick={() => pick('attack')}>
                  ⚔<span>공격</span>
                  <small>{sel.hero.pow + (sel.awakened ? 1 : 0) + (sel.charged ? RULES.focusCharge : 0)}</small>
                </button>
                <button className={mode.kind === 'target' && mode.order === 'guard' ? 'on' : selOrder?.kind === 'guard' ? 'set' : ''} disabled={!can('guard')} onClick={() => pick('guard')}>
                  🛡<span>막기</span>
                  <small>{sel.guardStreak > 0 ? '절반' : `반격${sel.hero.role === 'guardian' ? sel.hero.pow : 1}`}</small>
                </button>
                <button className={selOrder?.kind === 'focus' ? 'set' : ''} disabled={!can('focus')} onClick={() => pick('focus')}>
                  ✦<span>집중</span>
                  <small>기세+{sel.hero.role === 'tactician' ? 2 : 1}</small>
                </button>
                <button
                  className={mode.kind === 'target' && mode.order === 'skill' ? 'on' : selOrder?.kind === 'skill' ? 'set' : ''}
                  disabled={!can('skill') || spend + (selOrder?.kind === 'skill' ? 0 : skillCost(sel)) > me.momentum}
                  onClick={() => pick('skill')}
                >
                  {sk?.icon}
                  <span>{sk?.name}</span>
                  <small>{me.momentum - spend + (selOrder?.kind === 'skill' ? skillCost(sel) : 0) < skillCost(sel) ? `기세 ${Math.max(0, me.momentum - spend)}/${skillCost(sel)}` : `기세${skillCost(sel)}`}</small>
                </button>
                <button className={selOrder?.kind === 'swap' ? 'set' : ''} disabled={!can('swap')} onClick={() => pick('swap')}>
                  ↔<span>교대</span>
                  <small>{me.bench ? ROLE_INFO[me.bench.hero.role].name : '없음'}</small>
                </button>
              </div>
            )}
            <p className="preview">{sel?.bound ? '⛓ 속박되어 이번 라운드는 쉬어요. 다른 캐릭터에게 명령을 내리세요.' : selPreview}</p>
            <div className="row tight cmd-confirm">
              <button className="primary grow" disabled={!!error} onClick={confirm} title={error ?? ''}>
                {error && orders.some((o, i) => !o && alive(me.stage[i])) ? `명령 ${orders.filter((o, i) => o && alive(me.stage[i])).length}/${me.stage.filter(alive).length}` : '명령 공개!'}
              </button>
              <button onClick={() => setOrders(chooseOrders(state, 0, 'normal', seed.current++))} title="보통 AI가 추천하는 명령으로 채워요">
                추천
              </button>
              <button onClick={() => setOrders(baseOrders(state))}>초기화</button>
            </div>
          </>
        )}
      </div>

      {over && !hideResult && !popup && (
        <Modal onClose={() => setHideResult(true)} title={state.winner === 0 ? '🎉 승리했어요!' : state.winner === 1 ? '졌어요' : '무승부'}>
          <p className="muted">{state.endReason === 'hp' ? '남은 HP 합으로 판정했어요.' : `${state.reports.at(-1)?.round}라운드 만에 끝났어요.`}</p>
          {linesOn && endLines.map((l) => (
            <p key={l.uid} className="end-line">
              <b>{l.name}</b> “{l.text}”
            </p>
          ))}
          <div className="row">
            <button className="primary" onClick={onRematch}>
              다시 하기
            </button>
            <button onClick={onExit}>나가기</button>
          </div>
        </Modal>
      )}

      {unitPopup}
      {popup?.kind === 'menu' && (
        <Modal onClose={() => setPopup(null)} title="메뉴">
          <div className="menu-list">
            <button onClick={() => setPopup({ kind: 'log' })}>📜 지난 라운드 기록</button>
            <button onClick={() => setPopup({ kind: 'help' })}>❓ 명령과 보너스 설명</button>
            <button onClick={() => setPopup({ kind: 'tutorial' })}>🎓 처음 하는 분을 위한 안내</button>
            <button
              onClick={() => {
                const v = !hintsOn;
                setHintsOn(v);
                localStorage.setItem(HINT_KEY, v ? '1' : '0');
              }}
            >
              💡 힌트·위협 표시 {hintsOn ? '끄기' : '켜기'}
            </button>
            <button
              onClick={() => {
                const v = !linesOn;
                setLinesOn(v);
                localStorage.setItem(LINES_KEY, v ? '1' : '0');
              }}
            >
              💬 캐릭터 대사 {linesOn ? '끄기' : '켜기'}
            </button>
            <p className="muted small">상대: {foe.name} · AI {AI_LEVELS[level].name}</p>
            <p className="muted small">하던 대전은 라운드마다 저장돼요. 앱이 꺼져도 다시 열면 이어할 수 있어요.</p>
            <button className="danger" onClick={onExit}>
              그만하기
            </button>
          </div>
        </Modal>
      )}
      {popup?.kind === 'log' && (
        <Modal onClose={() => setPopup(null)} title="지난 라운드 기록">
          {state.reports.length === 0 && <p className="muted">아직 기록이 없어요.</p>}
          {[...state.reports].reverse().map((r) => (
            <div key={r.round} className="small">
              <b>라운드 {r.round}</b>
              <ul className="loglist">
                {r.events.map((e, i) => (
                  <li key={i}>{describeEvent(e, name, sideName)}</li>
                ))}
              </ul>
            </div>
          ))}
        </Modal>
      )}
      {popup?.kind === 'hints' && (
        <Modal onClose={() => setPopup(null)} title="지금 알아 두면 좋은 것">
          <ul className="hintlist">
            {hints.map((h, i) => (
              <li key={i}>
                {h.icon} {h.text}
              </li>
            ))}
          </ul>
          <p className="muted small">상대 카드 위 "예상 -n"은 상대가 아무것도 안 한다고 가정한 내 명령의 결과, 내 카드 위 ⚠n은 상대 전원이 그 캐릭터를 노릴 때 받을 수 있는 최대 피해예요. 실제로는 상대 명령에 따라 달라져요.</p>
        </Modal>
      )}
      {popup?.kind === 'help' && (
        <Modal onClose={() => setPopup(null)} title="명령 설명">
          <ul className="hintlist">
            <li>⚔ <b>공격</b>: 적 하나에게 POW만큼 피해. 상대가 막으면 0이 되고 반격을 받아요.</li>
            <li>🛡 <b>막기</b>: 자신이나 이웃 아군이 받는 첫 공격을 0으로, 공격자에게 반격 1(수호는 POW). 두 라운드 연속이면 절반만.</li>
            <li>✦ <b>집중</b>: 기세 +{RULES.focusMomentum}(책략 +{RULES.focusMomentum + 1}), 다음 공격 +{RULES.focusCharge}. 힘은 공격할 때까지 남아요. 집중하는 라운드에 돌격에게 맞으면 +2 더 아파요.</li>
            <li>★ <b>필살기</b>: 기세를 써서 고유 기술. 각성하면 비용 -1.</li>
            <li>↔ <b>교대</b>: 대기석과 바꾸고, 들어오는 캐릭터가 등장기를 써요. 대기석에서는 라운드마다 HP +{RULES.benchHeal}.</li>
          </ul>
          <p className="small">
            <b>순서</b>: 교대 → 막기·집중 → 공격(SPD 높은 순, 같으면 동시). <b>보너스</b>: 상성 +1, 같은 적 두 번째 공격 +1(연계), 태그가 같은 이웃이면 +2(인연), {RULES.climaxRound}라운드부터 +1.
          </p>
        </Modal>
      )}
      {popup?.kind === 'tutorial' && (
        <Modal
          onClose={() => {
            localStorage.setItem(TUTORIAL_KEY, '1');
            setPopup(null);
          }}
          title="🎓 3인 지휘전 시작하기"
        >
          <ol className="hintlist">
            <li>아래쪽이 내 캐릭터예요. 캐릭터를 누르고 명령 버튼을 고르세요. 공격과 막기는 대상 카드를 한 번 더 눌러요.</li>
            <li>세 명 모두 명령을 정하면 <b>명령 공개!</b>를 눌러요. 상대도 동시에 공개해요.</li>
            <li>상대 카드 위 <b>예상 -n</b>은 내 명령의 예상 피해, 내 카드 위 <b>⚠n</b>은 이번 라운드 받을 수 있는 최대 피해예요.</li>
            <li>상대가 집중(✦)했으면 세게 들어와요. 막을지, 먼저 쓰러뜨릴지 읽어 보세요.</li>
            <li>상대 3명을 먼저 쓰러뜨리면 이겨요. 막히면 <b>추천</b> 버튼을 눌러 보세요.</li>
          </ol>
          <p className="muted small">카드를 누르면 자세한 정보, ☰ 메뉴에서 기록과 설명을 볼 수 있어요.</p>
        </Modal>
      )}
    </div>
  );
}
