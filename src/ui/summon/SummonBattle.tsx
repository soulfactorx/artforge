// SPDX-License-Identifier: AGPL-3.0-or-later
// 소환 대전 화면: 위가 상대, 아래가 나. 손패를 눌러 빈칸에 소환하고, 내 캐릭터를 눌러 공격 대상을 고릅니다.
import { useEffect, useMemo, useRef, useState } from 'react';
import { SKILLS } from '../../game/skills';
import { Rng } from '../../game/rng';
import { traitText } from '../../game/traits';
import type { Hero } from '../../game/types';
import { chooseAction, chooseMulligan, type SummonAiLevel } from '../../summon/ai';
import {
  apply, attackDamage, attackTargets, IllegalAction, powerOf, roundOf, skillCost, skillTargets, SUMMON_RULES, SUMMON_SKILLS,
  type Action, type Side, type SummonEvent, type SummonState, type Target, type Unit,
} from '../../summon/engine';
import { SummonCardView } from './SummonCardView';
import { SUMMON_ROLE_TEXT } from './DeckEditor';

const ME: Side = 0;
const FOE: Side = 1;
type Sel = { k: 'hand'; i: number } | { k: 'unit'; slot: number } | { k: 'skill'; slot: number } | { k: 'engrave' } | null;

interface Props {
  initial: SummonState;
  heroes: Map<string, Hero>;
  level: SummonAiLevel;
  onExit: () => void;
  onRematch: () => void;
}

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
  void key;
  return { floats, faceFloats, ghosts, summoned, banner, drawn };
}

function findUnit(s: SummonState, uid: string): Unit | null {
  for (const p of s.players) for (const u of p.board) if (u?.uid === uid) return u;
  return null;
}

function eventLine(e: SummonEvent, before: SummonState, after: SummonState): string | null {
  const nm = (uid: string) => (findUnit(after, uid) ?? findUnit(before, uid))?.card.name ?? '캐릭터';
  const who = (s: Side) => (s === ME ? '나' : '상대');
  const slotName = (s: SummonState, side: Side, slot: number) => s.players[side].board[slot]?.card.name ?? '캐릭터';
  switch (e.t) {
    case 'turn':
      return `── ${who(e.side)}의 턴 (라운드 ${Math.ceil(e.turn / 2)}, 소환력 ${e.energy})`;
    case 'summon':
      return `${who(e.side)}: ${nm(e.uid)} 소환`;
    case 'engrave':
      return `${who(e.side)}: 카드 1장 각인, 기세 +${e.gain}`;
    case 'attack': {
      const a = slotName(before, e.side, e.slot);
      const t = e.target.kind === 'face' ? `${who(e.target.side)} 소환사` : slotName(before, e.target.side, e.target.slot);
      return `${a} → ${t} ${e.amount} 피해`;
    }
    case 'counter':
      return `  반격 ${e.amount}`;
    case 'reflect':
      return `  ${nm(e.uid)}의 반사! ${e.amount} 피해를 돌려줌`;
    case 'overflow':
      return `  돌파! 소환사에게 ${e.amount}`;
    case 'skill':
      return `${who(e.side)}: ${slotName(before, e.side, e.slot)}의 ${SKILLS[e.skill].icon} ${SKILLS[e.skill].name}`;
    case 'awaken':
      return `  ${nm(e.uid)} 각성 🔆`;
    case 'trait':
      return `  ${nm(e.uid)}의 특성 발동`;
    case 'ko':
      return `  ${nm(e.uid)} 쓰러짐`;
    case 'fatigue':
      return `${who(e.side)}: 덱이 비어 ${e.amount} 피해`;
    case 'climax':
      return '클라이맥스! 이제 모든 공격 피해 +1';
    case 'move':
      return `${who(e.side)}: 자리 옮김`;
    case 'win':
      return e.winner === 'draw' ? '무승부' : e.winner === ME ? '승리!' : '패배';
    default:
      return null;
  }
}

export function SummonBattle({ initial, heroes, level, onExit, onRematch }: Props) {
  const [state, setS] = useState<SummonState>(initial);
  const [anim, setAnim] = useState<Anim | null>(null);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  /** 화면에 보이는 상태(애니메이션 중에는 행동 전·후 상태를 차례로 보여 줌) */
  const s = anim ? anim.d : state;
  const [sel, setSel] = useState<Sel>(null);
  const [log, setLog] = useState<string[]>([]);
  const [replace, setReplace] = useState<number[]>([]);
  const [showLog, setShowLog] = useState(false);
  const [menu, setMenu] = useState(false);
  const rng = useRef(new Rng(initial.rng ^ 0x5eed));
  const me = s.players[ME];
  const foe = s.players[FOE];
  const myTurn = !anim && s.phase === 'play' && s.active === ME;

  useEffect(() => {
    document.body.classList.add('in-summon');
    return () => document.body.classList.remove('in-summon');
  }, []);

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
    const lines = ev.map((e) => eventLine(e, before, after)).filter((x): x is string => !!x);
    setLog((l) => [...l, ...lines].slice(-80));
    setSel(null);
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
    const hold = 520 + (impact.ghosts.length ? 380 : 0) + (impact.banner ? 450 : 0);
    if (lead && (lead.t === 'attack' || lead.t === 'skill')) {
      const actor = { side: lead.side, slot: lead.slot };
      const tgt = lead.t === 'attack' ? lead.target : lead.target;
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
  const canSummonHere = (slot: number) => myTurn && sel?.k === 'hand' && !me.board[slot];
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
    if (!ts.length) run({ t: 'skill', slot });
    else setSel({ k: 'skill', slot });
  };

  const hint = (() => {
    if (s.phase === 'mulligan') return '바꿀 카드를 눌러 고른 뒤 시작하세요';
    if (s.phase === 'over') return s.winner === ME ? '승리!' : s.winner === 'draw' ? '무승부' : '패배';
    if (!myTurn) return '상대 턴…';
    if (sel?.k === 'hand') return me.hand[sel.i].cost > me.energy ? `소환력이 모자라요 (⚡${me.hand[sel.i].cost})` : '소환할 빈칸을 누르세요';
    if (sel?.k === 'unit') return targets.length ? '공격할 대상을 누르세요' : me.board[sel.slot]!.attacksLeft <= 0 ? '이번 턴엔 공격할 수 없어요' : '공격할 수 있는 대상이 없어요';
    if (sel?.k === 'skill') return '필살기 대상을 누르세요';
    if (sel?.k === 'engrave') return '각인할(버릴) 카드를 누르세요. 기세 +2';
    return '손패를 눌러 소환하거나, 내 캐릭터를 눌러 공격하세요';
  })();

  const selUnit = sel && (sel.k === 'unit' || sel.k === 'skill') ? me.board[sel.slot] : null;
  const selCard = sel?.k === 'hand' ? me.hand[sel.i] : selUnit?.card;
  const preview = (t: Target) => (sel?.k === 'unit' ? attackDamage(s, ME, sel.slot, t) : null);

  const floatsFor = (uid: string) =>
    anim?.floats.get(uid)?.map((f, i) => (
      <span key={anim.key + ':' + i} className={'float ' + f.cls} style={{ animationDelay: `${i * 140}ms`, marginTop: -i * 22 }}>
        {f.text}
      </span>
    ));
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
        return (
          <div key={slot} className={'sslot' + (lit ? ' lit' : '')} onClick={() => (mine ? clickMySlot(slot) : undefined)}>
            {lit ? (sel?.k === 'hand' ? '여기에 소환' : '여기로 이동') : ''}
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
          onClick={() => (mine ? clickMySlot(slot) : clickFoe(slot))}
          className={unitClass(side, slot, u.uid)}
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
      <div className={'sbar' + (faceT ? ' targetable' : '') + (anim?.faceFloats[side].length ? ' hit' : '') + (s.active === side && s.phase === 'play' ? ' active' : '')} onClick={() => side === FOE && clickFoe('face')}>
        <span className="leader">
          {side === ME ? '🧙 나' : `🧙 ${p.name}`} <b className="lhp">❤{Math.max(0, p.hp)}</b>
          {faceDmg !== null && <span className="dmg-preview inline">⚔{faceDmg}</span>}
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

  if (s.phase === 'mulligan') {
    return (
      <div className="summon-screen">
        <h3 className="center-text">처음 손패 바꾸기</h3>
        <p className="muted small center-text">{s.first === ME ? '내가 선공이에요 (3장)' : '내가 후공이에요 (4장, 첫 두 턴 소환력 +1)'}. 바꿀 카드를 누르세요.</p>
        <div className="mull">
          {me.hand.map((c, i) => (
            <SummonCardView
              key={c.id + i}
              card={c}
              hero={hero(c.heroId)}
              dim={replace.includes(i)}
              onClick={() => setReplace(replace.includes(i) ? replace.filter((x) => x !== i) : [...replace, i])}
              overlay={replace.includes(i) ? <span className="mull-x">바꿈</span> : null}
            />
          ))}
        </div>
        <button className="primary big" onClick={() => run({ t: 'mulligan', side: ME, replace })}>
          {replace.length ? `${replace.length}장 바꾸고 시작` : '이대로 시작'}
        </button>
      </div>
    );
  }

  return (
    <div className="summon-screen">
      <div className="stopbar">
        <button className="ghost" onClick={() => setMenu(true)} aria-label="메뉴">
          ☰
        </button>
        <span className="small muted">
          라운드 {roundOf(s)}
          {roundOf(s) >= SUMMON_RULES.climaxRound ? ' · 🔥클라이맥스' : ''}
        </span>
        <button className="ghost small" onClick={() => setShowLog(!showLog)}>
          기록
        </button>
      </div>
      <div className="foe-hand" aria-label={`상대 손패 ${foe.hand.length}장`}>
        {foe.hand.map((_, i) => (
          <i key={i} className="cardback" style={{ ['--i' as string]: i - (foe.hand.length - 1) / 2 }} />
        ))}
      </div>
      {leaderBar(FOE)}
      <div className="sboard foe">{board(FOE)}</div>
      <div className={'smid' + (myTurn ? ' mine' : '')}>{hint}</div>
      <div className="sboard me">{board(ME)}</div>
      {leaderBar(ME)}
      <div className="sactions">
        {selUnit && sel && 'slot' in sel ? (
          <div className="sinfo">
            <div className="small">
              <b>{selUnit.card.name}</b> {SUMMON_ROLE_TEXT[selUnit.card.role]}
            </div>
            <div className="small muted">
              {SKILLS[selUnit.card.skill].icon} {SKILLS[selUnit.card.skill].name}: {SUMMON_SKILLS[selUnit.card.skill].text}
              {selUnit.card.trait ? ` · ✧ ${traitText(selUnit.card.trait)}` : ''}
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
              {selCard.trait ? ` · ✧ ${traitText(selCard.trait)}` : ''}
            </div>
          </div>
        ) : (
          <div className="sinfo small muted">맞은편 칸에 적이 있으면 상대 소환사를 칠 수 없어요(맞섬). 수호 옆 적은 고를 수 없어요(엄호).</div>
        )}
        <div className="sbtns">
          {selUnit && sel && 'slot' in sel && myTurn && (
            <button className={sel.k === 'skill' ? 'on' : ''} disabled={!skillTargets(s, ME, sel.slot)} onClick={() => (sel.k === 'skill' ? setSel({ k: 'unit', slot: sel.slot }) : useSkill(sel.slot))}>
              {SKILLS[selUnit.card.skill].icon} 필살기 ✦{skillCost(selUnit)}
            </button>
          )}
          <button className={sel?.k === 'engrave' ? 'on' : ''} disabled={!myTurn || me.engraved || !me.hand.length} onClick={() => setSel(sel?.k === 'engrave' ? null : { k: 'engrave' })}>
            각인 ✦+2
          </button>
          <button className="primary" disabled={!myTurn} onClick={() => run({ t: 'end' })}>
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
            className={anim?.drawn === i ? 'drawn' : ''}
            onClick={() => clickHand(i)}
          />
        ))}
        {!me.hand.length && <span className="muted small">손패가 없어요</span>}
      </div>
      {anim?.banner && (
        <div className="turn-banner" key={anim.key}>
          {anim.banner}
        </div>
      )}
      {showLog && (
        <div className="modal-bg" onClick={() => setShowLog(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="modal-title">대전 기록</h3>
            <div className="slog">
              {log.length ? log.map((l, i) => <div key={i}>{l}</div>) : <span className="muted">아직 기록이 없어요</span>}
            </div>
            <button onClick={() => setShowLog(false)}>닫기</button>
          </div>
        </div>
      )}
      {menu && (
        <div className="modal-bg" onClick={() => setMenu(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="modal-title">소환 대전</h3>
            <div className="menu-list">
              <button onClick={() => setMenu(false)}>계속하기</button>
              <button onClick={onRematch}>새 판 시작</button>
              <button className="danger" onClick={onExit}>
                그만두고 나가기
              </button>
            </div>
          </div>
        </div>
      )}
      {s.phase === 'over' && (
        <div className="modal-bg">
          <div className="modal center-text">
            <h2>{s.winner === ME ? '🏆 승리!' : s.winner === 'draw' ? '무승부' : '패배…'}</h2>
            <p className="muted">
              {roundOf(s)}라운드 · 내 소환사 ❤{Math.max(0, me.hp)} · 상대 ❤{Math.max(0, foe.hp)}
            </p>
            <div className="row center-row">
              <button onClick={onExit}>나가기</button>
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

