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
  const [s, setS] = useState<SummonState>(initial);
  const [sel, setSel] = useState<Sel>(null);
  const [log, setLog] = useState<string[]>([]);
  const [hits, setHits] = useState<{ key: number; units: Map<string, number>; face: [number, number] }>({ key: 0, units: new Map(), face: [0, 0] });
  const [replace, setReplace] = useState<number[]>([]);
  const [showLog, setShowLog] = useState(false);
  const [menu, setMenu] = useState(false);
  const rng = useRef(new Rng(initial.rng ^ 0x5eed));
  const me = s.players[ME];
  const foe = s.players[FOE];
  const myTurn = s.phase === 'play' && s.active === ME;

  useEffect(() => {
    document.body.classList.add('in-summon');
    return () => document.body.classList.remove('in-summon');
  }, []);

  const run = (a: Action) => {
    try {
      const r = apply(s, a);
      const lines = r.events.map((e) => eventLine(e, s, r.state)).filter((x): x is string => !!x);
      setLog((l) => [...l, ...lines].slice(-80));
      const units = new Map<string, number>();
      const face: [number, number] = [0, 0];
      for (const e of r.events) {
        if (e.t === 'damage') units.set(e.uid, (units.get(e.uid) ?? 0) + e.amount);
        if (e.t === 'face' || e.t === 'fatigue') face[e.side] += e.amount;
      }
      if (units.size || face[0] || face[1]) setHits((h) => ({ key: h.key + 1, units, face }));
      setS(r.state);
      setSel(null);
    } catch (err) {
      if (!(err instanceof IllegalAction)) throw err;
      setSel(null);
    }
  };

  // 상대(AI) 턴: 한 행동씩 천천히
  useEffect(() => {
    if (s.phase === 'mulligan' && !s.players[FOE].mulliganDone) {
      setS(apply(s, { t: 'mulligan', side: FOE, replace: chooseMulligan(s, FOE) }).state);
      return;
    }
    if (s.phase !== 'play' || s.active !== FOE) return;
    const id = window.setTimeout(() => run(chooseAction(s, level, rng.current)), 650);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s]);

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

  const board = (side: Side) =>
    s.players[side].board.map((u, slot) => {
      const mine = side === ME;
      const tgt = !mine ? isTarget(FOE, slot) : sel?.k === 'skill' && isTarget(ME, slot);
      const hit = u ? hits.units.get(u.uid) : undefined;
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
          className={hit ? 'hit' : ''}
          overlay={
            <>
              {hit ? (
                <span className="float" key={hits.key}>
                  -{hit}
                </span>
              ) : null}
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
      <div className={'sbar' + (faceT ? ' targetable' : '') + (s.active === side && s.phase === 'play' ? ' active' : '')} onClick={() => side === FOE && clickFoe('face')}>
        <span className="leader">
          {side === ME ? '🧙 나' : `🧙 ${p.name}`} <b className="lhp">❤{Math.max(0, p.hp)}</b>
          {faceDmg !== null && <span className="dmg-preview inline">⚔{faceDmg}</span>}
        </span>
        {hits.face[side] > 0 && (
          <span className="float" key={hits.key}>
            -{hits.face[side]}
          </span>
        )}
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
      <div className="shand">
        {me.hand.map((c, i) => (
          <SummonCardView
            key={c.id + ':' + i}
            card={c}
            hero={hero(c.heroId)}
            selected={sel?.k === 'hand' && sel.i === i}
            dim={myTurn && sel?.k !== 'engrave' && c.cost > me.energy}
            targetable={sel?.k === 'engrave'}
            onClick={() => clickHand(i)}
          />
        ))}
        {!me.hand.length && <span className="muted small">손패가 없어요</span>}
      </div>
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

