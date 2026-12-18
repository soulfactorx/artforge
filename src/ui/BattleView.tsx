// SPDX-License-Identifier: AGPL-3.0-or-later
// 대전 화면: 명령 고르기 → 동시 공개 → 해결 연출
import { useEffect, useMemo, useRef, useState } from 'react';
import { AI_LEVELS, chooseOrders, type AiLevel } from '../game/ai';
import { alive, legalOrders, RULES, skillCost, validateOrders, type BattleEvent, type BattleState, type Order, type Orders, type RoundReport, type Side, type Unit } from '../game/battle';
import { ROLE_INFO } from '../game/hero';
import { SKILLS } from '../game/skills';
import { HeroCard } from './HeroCard';
import { resolveRound } from '../game/battle';

const SLOT_NAME = ['왼쪽', '가운데', '오른쪽'];
const STEP_MS = 650;

type Mode = { kind: 'idle' } | { kind: 'target'; order: 'attack' | 'guard' | 'skill'; slot: number };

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
      return `${name(e.uid)}의 필살기 ${SKILLS[e.skill].icon} ${SKILLS[e.skill].name}${e.target ? ` → ${name(e.target)}` : ''}`;
    case 'hit':
      if (e.reflected) return `${name(e.from.uid)}의 공격을 ${name(e.to.uid)}이(가) 반사! ${name(e.from.uid)} -${e.amount}`;
      if (e.blocked === 'full') return `${name(e.from.uid)} → ${name(e.to.uid)} 막힘!`;
      return `${name(e.from.uid)} → ${name(e.to.uid)} -${e.amount}${e.blocked === 'half' ? ' (절반 막힘)' : ''}${e.tags.length ? ` [${e.tags.join(', ')}]` : ''}`;
    case 'counter':
      return `${name(e.from.uid)}의 반격 → ${name(e.to.uid)} -${e.amount}`;
    case 'damage':
      return `${e.source}: ${name(e.to.uid)} -${e.amount}`;
    case 'heal':
      return `${name(e.uid)} HP +${e.amount}`;
    case 'awaken':
      return `${name(e.uid)} 각성! POW +1, 필살기 비용 -1`;
    case 'idle':
      return `${name(e.uid)} ${e.reason === 'bound' ? '속박되어 행동 불가' : e.reason === 'ko' ? '쓰러져 행동 못 함' : '무대를 떠나 행동 못 함'}`;
    case 'push':
      return `${name(e.out)}이(가) 밀려나고 ${name(e.in)}이(가) 들어옴`;
    case 'revive':
      return `${name(e.uid)} 재기! 대기석으로 돌아옴`;
    case 'steal':
      return `${sideName(e.side)}이(가) 기세 ${e.amount} 탈취`;
    case 'ko':
      return `${name(e.uid)} 쓰러짐`;
    case 'enter':
      return `${name(e.uid)}이(가) ${SLOT_NAME[e.slot]} 무대로`;
    case 'rest':
      return `${name(e.uid)} 대기석에서 휴식 HP +${e.amount}`;
  }
}

function orderLabel(o: Order | null | undefined, unit: Unit | null, foeName: (slot: number) => string, myName: (slot: number) => string, selfSlot: number): string {
  if (!o) return '';
  switch (o.kind) {
    case 'attack':
      return `⚔ ${foeName(o.target)}`;
    case 'guard':
      return o.target === selfSlot ? '🛡 자신' : `🛡 ${myName(o.target)}`;
    case 'focus':
      return '✦ 집중';
    case 'skill': {
      const sk = unit ? SKILLS[unit.hero.skill] : null;
      return `${sk?.icon ?? '★'} ${sk?.name ?? ''}${o.target !== undefined ? ` ${sk?.target === 'ally' ? myName(o.target) : foeName(o.target)}` : ''}`;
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

interface Props {
  initial: BattleState;
  level: AiLevel;
  onExit: () => void;
  onRematch: () => void;
}

export function BattleView({ initial, level, onExit, onRematch }: Props) {
  const [state, setState] = useState(initial);
  const [orders, setOrders] = useState<Orders>([null, null, null]);
  const [selected, setSelected] = useState(0);
  const [mode, setMode] = useState<Mode>({ kind: 'idle' });
  /** 연출 중인 라운드: 해결 전 상태와 결과 */
  const [play, setPlay] = useState<{ before: BattleState; after: BattleState; report: RoundReport; step: number } | null>(null);
  const [showLog, setShowLog] = useState(false);
  const seed = useRef(Math.floor(Math.random() * 1e9));

  const me = state.sides[0];
  const foe = state.sides[1];
  const shown = play ? play.before : state;
  const units = useMemo(() => allUnits(play ? play.after : state), [play, state]);
  const beforeUnits = useMemo(() => allUnits(shown), [shown]);
  const hp = useMemo(() => hpAfter(play?.report ?? null, play?.step ?? 0, beforeUnits), [play, beforeUnits]);
  const name = (uid: string) => units.get(uid)?.unit.hero.name ?? beforeUnits.get(uid)?.unit.hero.name ?? '?';
  const sideName = (s: Side) => state.sides[s].name;

  // 첫 번째로 명령이 비어 있는 칸을 선택
  useEffect(() => {
    if (play || state.winner !== null) return;
    const first = me.stage.findIndex((u, i) => alive(u) && !orders[i]);
    if (first >= 0 && (orders[selected] || !alive(me.stage[selected]))) setSelected(first);
  }, [orders, play, state, me.stage, selected]);

  // 연출 진행
  useEffect(() => {
    if (!play) return;
    if (play.step >= play.report.events.length) {
      const t = setTimeout(() => {
        setState(play.after);
        setPlay(null);
        setOrders([null, null, null]);
        setMode({ kind: 'idle' });
      }, 500);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setPlay({ ...play, step: play.step + 1 }), play.step === 0 ? 900 : STEP_MS);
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

  const targetable = (side: Side, i: number): boolean => {
    if (mode.kind !== 'target') return false;
    const opts = legal(mode.slot).filter((o) => o.kind === mode.order);
    const sk = alive(me.stage[mode.slot]) ? SKILLS[me.stage[mode.slot]!.hero.skill] : null;
    const onFoe = mode.order === 'attack' || (mode.order === 'skill' && sk?.target === 'enemy');
    if ((side === 1) !== onFoe) return false;
    return opts.some((o) => (o as { target?: number }).target === i);
  };

  const tapCard = (side: Side, i: number) => {
    if (play || state.winner !== null) return;
    if (mode.kind === 'target' && targetable(side, i)) {
      const o = legal(mode.slot).find((x) => x.kind === mode.order && (x as { target?: number }).target === i);
      if (o) setOrder(mode.slot, o);
      return;
    }
    if (side === 0 && alive(me.stage[i])) {
      setSelected(i);
      setMode({ kind: 'idle' });
    }
  };

  const confirm = () => {
    if (error) return;
    const ai = chooseOrders(state, 1, level, seed.current++);
    const { state: after, report } = resolveRound(state, orders, ai);
    setPlay({ before: state, after, report, step: 0 });
    setShowLog(false);
  };

  const suggest = () => setOrders(chooseOrders(state, 0, 'normal', seed.current++));

  const sel = me.stage[selected];
  const selLegal = alive(sel) ? legal(selected) : [];
  const can = (k: Order['kind']) => selLegal.some((o) => o.kind === k);
  const sk = alive(sel) ? SKILLS[sel.hero.skill] : null;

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
    if (event.t === 'ko' && event.uid === uid) return <span className="float ko">쓰러짐</span>;
    return null;
  };

  const viewUnit = (u: Unit | null): Unit | null => (u ? { ...u, hp: hp.get(u.uid) ?? u.hp } : null);
  const revealed = play ? play.report.orders : null;

  const renderSide = (side: Side) => {
    const sd = shown.sides[side];
    return (
      <div className={`stage side${side}`}>
        {sd.stage.map((u, i) => {
          if (!u) return <div key={i} className="slot empty">비었음</div>;
          const vu = viewUnit(u)!;
          const myOrder = side === 0 ? (revealed ? revealed[0][i] : orders[i]) : revealed ? revealed[1][i] : null;
          const label = orderLabel(myOrder, u, (s) => SLOT_NAME[s], (s) => SLOT_NAME[s], i);
          return (
            <div key={u.uid} className="slot">
              <HeroCard
                hero={u.hero}
                unit={vu}
                size="md"
                selected={!play && side === 0 && i === selected && state.winner === null}
                targetable={targetable(side, i)}
                dim={vu.hp <= 0}
                className={active.has(u.uid) ? 'active' : ''}
                onClick={() => tapCard(side, i)}
                badge={label ? <span className={`order ${myOrder?.kind}`}>{label}</span> : null}
                overlay={floatFor(u.uid)}
              />
            </div>
          );
        })}
      </div>
    );
  };

  const pips = (n: number, planned = 0) => (
    <span className="pips" title={`기세 ${n}/${RULES.maxMomentum}`}>
      {Array.from({ length: RULES.maxMomentum }, (_, i) => (
        <i key={i} className={i < n - planned ? 'on' : i < n ? 'spent' : ''} />
      ))}
    </span>
  );

  const benchView = (side: Side) => {
    const b = shown.sides[side].bench;
    return (
      <div className="bench">
        <span className="bench-label">대기석</span>
        {b ? <HeroCard hero={b.hero} unit={viewUnit(b)} size="sm" className={active.has(b.uid) ? 'active' : ''} overlay={floatFor(b.uid)} /> : <span className="muted">없음</span>}
      </div>
    );
  };

  const climax = shown.round >= RULES.climaxRound;
  const over = state.winner !== null && !play;

  return (
    <div className="battle">
      <div className="bar foe">
        <b>{foe.name}</b> <span className="muted">AI {AI_LEVELS[level].name}</span>
        {pips(shown.sides[1].momentum)}
        <span className="ko">쓰러뜨림 {shown.sides[0].ko}/{RULES.koToWin}</span>
      </div>
      {benchView(1)}
      {renderSide(1)}
      <div className={`midline ${climax ? 'climax' : ''}`}>
        {play ? (
          <span className="event">{event ? describeEvent(event, name, sideName) : '명령 공개!'}</span>
        ) : over ? (
          <span className="event">{state.winner === 0 ? '🎉 승리!' : state.winner === 1 ? '패배…' : '무승부'}</span>
        ) : (
          <span>
            라운드 {state.round}/{RULES.maxRounds}
            {climax ? ' · 🔥 클라이맥스(피해 +1)' : state.round === RULES.climaxRound - 1 ? ' · 다음 라운드부터 클라이맥스' : ''}
          </span>
        )}
      </div>
      {renderSide(0)}
      {benchView(0)}
      <div className="bar me">
        <b>{me.name}</b>
        {pips(shown.sides[0].momentum, play ? 0 : spend)}
        <span className="ko">쓰러뜨림 {shown.sides[1].ko}/{RULES.koToWin}</span>
      </div>

      {over ? (
        <div className="panel result">
          <h3>{state.winner === 0 ? '승리했어요!' : state.winner === 1 ? '졌어요' : '무승부'}</h3>
          <p className="muted">
            {state.endReason === 'hp' ? `${RULES.maxRounds}라운드가 끝나 남은 HP로 판정했어요.` : `${state.reports.at(-1)?.round}라운드 만에 끝났어요.`}
          </p>
          <div className="row">
            <button className="primary" onClick={onRematch}>
              다시 하기
            </button>
            <button onClick={onExit}>나가기</button>
          </div>
        </div>
      ) : play ? (
        <div className="panel">
          <button onClick={() => setPlay({ ...play, step: play.report.events.length })}>건너뛰기 ⏭</button>
        </div>
      ) : (
        <div className="panel command">
          {alive(sel) && (
            <>
              <div className="cmd-head">
                <b>{sel.hero.name}</b>에게 명령 <span className="muted">({SLOT_NAME[selected]})</span>
                {mode.kind === 'target' && <span className="hint"> · {mode.order === 'guard' ? '지켜 줄 아군' : sk?.target === 'ally' && mode.order === 'skill' ? '대상 아군' : '대상 적'}을 누르세요</span>}
              </div>
              <div className="cmds">
                <button className={mode.kind === 'target' && mode.order === 'attack' ? 'on' : ''} disabled={!can('attack')} onClick={() => pick('attack')}>
                  ⚔ 공격
                  <small>POW {sel.hero.pow + (sel.awakened ? 1 : 0)}{sel.charged ? '+2' : ''}</small>
                </button>
                <button className={mode.kind === 'target' && mode.order === 'guard' ? 'on' : ''} disabled={!can('guard')} onClick={() => pick('guard')}>
                  🛡 막기
                  <small>{sel.guardStreak > 0 ? '지쳐서 절반' : sel.hero.role === 'guardian' ? `반격 ${sel.hero.pow}` : '반격 1'}</small>
                </button>
                <button disabled={!can('focus')} onClick={() => pick('focus')}>
                  ✦ 집중
                  <small>기세 +{sel.hero.role === 'tactician' ? 2 : 1}</small>
                </button>
                <button className={mode.kind === 'target' && mode.order === 'skill' ? 'on' : ''} disabled={!can('skill') || spend + (orders[selected]?.kind === 'skill' ? 0 : skillCost(sel)) > me.momentum} onClick={() => pick('skill')} title={sk?.text}>
                  {sk?.icon} {sk?.name}
                  <small>기세 {skillCost(sel)}</small>
                </button>
                <button disabled={!can('swap')} onClick={() => pick('swap')}>
                  ↔ 교대
                  <small>{me.bench ? ROLE_INFO[me.bench.hero.role].name + ' 등장기' : '대기석 없음'}</small>
                </button>
                {sel.bound && (
                  <button onClick={() => pick('rest')}>
                    ⛓ 쉼<small>속박됨</small>
                  </button>
                )}
              </div>
              <p className="skill-text muted">
                {sk?.icon} {sk?.name}: {sk?.text}
              </p>
            </>
          )}
          <div className="row">
            <button className="primary" disabled={!!error} onClick={confirm}>
              명령 공개!
            </button>
            <button onClick={suggest} title="보통 AI가 추천하는 명령으로 채워요">
              추천
            </button>
            <button onClick={() => setOrders([null, null, null])}>초기화</button>
          </div>
          {error && <p className="muted small">{error}</p>}
        </div>
      )}

      {state.reports.length > 0 && (
        <details className="log" open={showLog} onToggle={(e) => setShowLog((e.target as HTMLDetailsElement).open)}>
          <summary>지난 라운드 기록</summary>
          {[...state.reports].reverse().slice(0, 3).map((r) => (
            <div key={r.round}>
              <b>라운드 {r.round}</b>
              <ul>
                {r.events.map((e, i) => (
                  <li key={i}>{describeEvent(e, name, sideName)}</li>
                ))}
              </ul>
            </div>
          ))}
        </details>
      )}
      {!over && (
        <div className="row end">
          <button className="ghost" onClick={onExit}>
            그만하기
          </button>
        </div>
      )}
    </div>
  );
}
