// SPDX-License-Identifier: AGPL-3.0-or-later
// 한 장 대결(실험실): 캐릭터 카드만, 매 턴 서로 한 장씩 동시에 내는 최소 규칙 화면.
// 낸 카드는 쓰러질 때까지 필드 줄에 남고, 맨 앞 카드끼리 싸웁니다.
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useBack } from './back';
import { canPlay, clashLine, createDuel, isCharacter, DUEL_RULES, duelAiPick, lineOpen, playRound, validateDuelDeck, type DuelClash, type DuelState, type DuelUnit } from '../engine/duel';
import type { Card } from '../engine/types';
import { SQUAD_CHAR_DECKS } from '../data/squadSamples';
import { useApp } from '../store/store';
import { useSettings } from '../store/settings';
import { burst, floatText, lunge, shake } from '../fx/effects';
import { resolveFx } from '../fx/battleFx';
import { playSound } from '../fx/sound';
import { ELEMENT_COLOR } from '../engine/labels';
import { CardView } from './CardView';
import { cardMap } from './lookup';

interface DeckChoice {
  id: string;
  name: string;
  cards: Card[];
  problems: string[];
}

const R = DUEL_RULES;
const MY_CARDS = 'duel_my_cards';

type Phase = 'launch' | 'reveal' | 'clash' | 'hit' | 'done';
interface Anim {
  prev: DuelState;
  next: DuelState;
  phase: Phase;
  /** 내가 낸 카드(빈손이면 null)와 손패에서의 위치 */
  mine: string | null;
  from: DOMRect | null;
}

const RULE_LINES = [
  `덱은 캐릭터 카드만 써요(최대 ${R.deckSize}장, 다른 종류는 빠져요). 생명력은 서로 ${R.life}, 손패 ${R.hand}장으로 시작해요.`,
  `⚡ 힘: 처음에 ${R.startPower}, 매 턴 ${R.powerPerTurn}씩 쌓여요(최대 ${R.maxPower}). 안 쓴 힘은 다음 턴으로 넘어가요.`,
  '매 턴 두 사람이 손패에서 캐릭터 한 장씩 몰래 골라 동시에 공개해요. 카드를 내려면 코스트만큼 힘을 써요. 빈손으로 힘을 모아도 돼요.',
  `낸 카드는 체력이 0이 될 때까지 필드에 남아요. 새로 낸 카드는 내 필드 줄 맨 뒤에 서서 기다려요(줄에는 ${R.lineSize}장까지).`,
  '매 턴 양쪽 맨 앞 카드끼리 서로 공격력만큼 체력을 깎아요. 다친 체력은 회복되지 않아요.',
  '맨 앞 카드가 쓰러지면 다음 턴에 뒤에서 기다리던 카드가 앞으로 나와요.',
  '상대를 쓰러뜨리고 남은 피해는 상대 생명력으로 넘어가요(관통). 상대 필드가 비어 있으면 내 맨 앞 카드가 상대 생명력을 그대로 때려요.',
  '카드를 낸 사람만 한 장 뽑아요.',
  `상대 생명력을 0으로 만들면 승리. 둘 다 카드가 다 떨어지거나 ${R.maxRounds}턴이 지나면 생명력이 많은 쪽이 이겨요.`,
  '지금은 코스트·공격력·체력만 써요. 키워드·효과·속성은 아직 아무 일도 하지 않아요.',
];

/** 연출 중 필드 줄: 이전 줄 + 이번에 낸 카드(맨 뒤) */
function stagedLine(a: Anim, side: 0 | 1): DuelUnit[] {
  const c = a.next.history[0];
  const line = a.prev.players[side].line.map((u) => ({ ...u }));
  const iid = c.playedIid[side];
  const card = c.played[side];
  if (iid && card) line.push({ iid, card, hp: card.health });
  return line;
}

function resultText(c: DuelClash | undefined): { text: string; cls: string } {
  if (!c) return { text: '', cls: '' };
  const [lm, lf] = c.lifeLost;
  const parts: string[] = [];
  if (lf) parts.push(`AI -${lf}`);
  if (lm) parts.push(`나 -${lm}`);
  const deaths = c.fronts.filter((f) => f && f.after <= 0).length;
  if (!parts.length) parts.push(!c.fronts[0] && !c.fronts[1] ? '둘 다 힘을 모았어요' : deaths ? '쓰러뜨렸어요' : '맞붙었어요');
  return { text: parts.join(' · '), cls: lf > lm ? 'win' : lm > lf ? 'lose' : '' };
}

export function DuelPage() {
  const app = useApp();
  const decks = useMemo<DeckChoice[]>(() => {
    const map = cardMap(app);
    const mine = app.decks.map((d) => {
      const cards = d.cardIds.map((id) => map.get(id)).filter((c): c is Card => !!c);
      return { id: d.id, name: d.name, cards, problems: validateDuelDeck(cards) };
    });
    // 내가 만든 캐릭터 카드 전부(덱을 따로 짜지 않아도 바로 대결). 모자라면 반복해서 최소 장수를 채움
    const chars = app.cards.filter(isCharacter);
    const own: DeckChoice = {
      id: MY_CARDS,
      name: `내 캐릭터 카드 (${chars.length}장${chars.length && chars.length < R.minDeck ? `, 반복해서 ${R.minDeck}장` : ''})`,
      cards: chars.length ? Array.from({ length: Math.max(chars.length, R.minDeck) }, (_, i) => chars[i % chars.length]) : [],
      problems: chars.length ? [] : ['아직 만든 캐릭터 카드가 없어요. "카드 만들기"에서 사진으로 캐릭터 카드를 만들어 보세요'],
    };
    return [own, ...SQUAD_CHAR_DECKS.map((d) => ({ id: d.id, name: `샘플: ${d.name}`, cards: d.cards, problems: [] })), ...mine];
  }, [app]);
  const hasMine = app.cards.some(isCharacter);
  const [myDeck, setMyDeck] = useState(hasMine ? MY_CARDS : SQUAD_CHAR_DECKS[0].id);
  const [foeDeck, setFoeDeck] = useState(SQUAD_CHAR_DECKS[1].id);
  const [game, setGame] = useState<DuelState | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  useBack(!!pick, () => setPick(null));
  const settings = useSettings();
  const [anim, setAnim] = useState<Anim | null>(null);
  const [lastDrawn, setLastDrawn] = useState<string | null>(null);

  // 단계 진행: 내기(카드가 날아감) → 공개(뒤집기) → 맨 앞끼리 맞부딪침 → 생명력 피해 → 끝
  useEffect(() => {
    if (!anim) return;
    const c = anim.next.history[0];
    const anyFront = !!(c.fronts[0] || c.fronts[1]);
    const dur = { launch: 520, reveal: 560, clash: anyFront ? 760 : 0, hit: 700, done: 0 }[anim.phase];
    const nextPhase: Record<Phase, Phase | null> = { launch: 'reveal', reveal: 'clash', clash: c.lifeLost.some((l) => l > 0) ? 'hit' : 'done', hit: 'done', done: null };
    if (anim.phase === 'done') {
      const prevIds = new Set(anim.prev.players[0].hand.map((h) => h.iid));
      setLastDrawn(anim.next.players[0].hand.find((h) => !prevIds.has(h.iid))?.iid ?? null);
      setGame(anim.next);
      setAnim(null);
      if (anim.next.winner !== null && settings.sound) playSound(anim.next.winner === 0 ? 'win' : anim.next.winner === 1 ? 'lose' : 'turn', settings.volume);
      return;
    }
    const t = setTimeout(() => setAnim((a) => (a === anim ? { ...a, phase: nextPhase[a.phase]! } : a)), dur);
    return () => clearTimeout(t);
  }, [anim, settings]);

  // 단계마다 한 번씩 연출
  useLayoutEffect(() => {
    if (!anim) return;
    const c = anim.next.history[0];
    const power = settings.fxIntensity;
    const sfx = (id: Parameters<typeof playSound>[0]) => settings.sound && playSound(id, settings.volume);
    const el = (sel: string) => document.querySelector(sel);
    const unitEl = (iid: string | null | undefined) => (iid ? el(`.duel-field [data-unit="${CSS.escape(iid)}"] .card, .duel-field [data-unit="${CSS.escape(iid)}"] .duel-cardback`) : null);
    const barEl = (side: number) => el(`[data-bar="${side}"]`);
    const mid = (e: Element | null) => {
      const r = e?.getBoundingClientRect();
      return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
    };
    if (anim.phase === 'launch') {
      // 손패에서 내 필드 줄 맨 뒤로 날아가기
      const e = unitEl(anim.mine);
      const to = e?.getBoundingClientRect();
      if (e && to && anim.from) {
        const dx = anim.from.left + anim.from.width / 2 - (to.left + to.width / 2);
        const dy = anim.from.top + anim.from.height / 2 - (to.top + to.height / 2);
        const sc = anim.from.width / to.width;
        e.animate(
          [
            { transform: `translate(${dx}px, ${dy}px) scale(${sc})`, opacity: 0.9 },
            { transform: `translate(${dx * 0.3}px, ${dy * 0.3 - 30}px) scale(1.12) rotate(-4deg)`, opacity: 1, offset: 0.6 },
            { transform: 'translate(0,0) scale(1)', opacity: 1 },
          ],
          { duration: 420, easing: 'cubic-bezier(.2,.8,.3,1)' },
        );
      }
      if (anim.mine) sfx('play');
    } else if (anim.phase === 'reveal') {
      const p = mid(unitEl(c.playedIid[1]));
      if (p && c.played[1]) {
        burst('sparkle', p.x, p.y, ELEMENT_COLOR[c.played[1].element], power);
        sfx('summon');
      }
    } else if (anim.phase === 'clash') {
      // 맨 앞 카드가 상대 맨 앞(없으면 상대 생명력 바)으로 돌진
      let hitAt = 0;
      const targets: (Element | null)[] = [null, null];
      c.fronts.forEach((f, i) => {
        if (!f) return;
        const from = unitEl(f.iid);
        const target = c.fronts[1 - i] ? unitEl(c.fronts[1 - i]!.iid) : barEl(1 - i);
        targets[i] = target;
        const fr = from?.getBoundingClientRect();
        const tr = target?.getBoundingClientRect();
        if (from && fr && tr) hitAt = Math.max(hitAt, lunge(from, tr, fr, Math.round(60 + 40 * power)));
      });
      const t = setTimeout(() => {
        c.fronts.forEach((f, i) => {
          if (!f) return;
          const fx = resolveFx(f.card, app.cardFx);
          const target = targets[i];
          const p = mid(target);
          if (p) {
            burst(fx.effect, p.x, p.y, ELEMENT_COLOR[f.card.element], power);
            if (c.fronts[1 - i]) floatText(p.x, p.y - 20, `-${f.card.attack}`, 'dmg');
          }
          shake(target, power);
          sfx(fx.sound);
        });
        if (c.fronts.some((f) => f && f.after <= 0)) setTimeout(() => sfx('death'), 220);
      }, hitAt);
      return () => clearTimeout(t);
    } else if (anim.phase === 'hit') {
      // 생명력 피해(관통 또는 빈 필드)
      c.lifeLost.forEach((l, i) => {
        if (!l) return;
        const bar = barEl(i);
        const p = mid(bar);
        if (p) {
          burst('impact', p.x, p.y, '#ff6a5a', power * 1.2);
          floatText(p.x, p.y, `-${l}`, 'big');
        }
        shake(bar, power * 1.4);
      });
      sfx('hurt');
    }
  }, [anim?.phase]);

  const start = () => {
    const a = decks.find((d) => d.id === myDeck)!;
    const b = decks.find((d) => d.id === foeDeck)!;
    setAnim(null);
    setLastDrawn(null);
    setGame(createDuel(R, { name: '나', deck: a.cards }, { name: 'AI', deck: b.cards, isAI: true }, (Date.now() >>> 0) ^ 0xd0e1));
    setPick(null);
  };

  if (!game) {
    const ok = (id: string) => !decks.find((d) => d.id === id)?.problems.length;
    return (
      <div className="page squad-setup">
        <h1>🧪 한 장 대결 (실험)</h1>
        <p className="muted">가장 작은 규칙에서 시작해 재미있는 기능을 하나씩 더해 가는 모드예요. 다른 대전 규칙과는 따로 돌아가요.</p>
        <ul className="squad-rules">{RULE_LINES.map((l) => <li key={l}>{l}</li>)}</ul>
        <div className="row">
          <label>내 덱 <DeckSelect decks={decks} value={myDeck} onChange={setMyDeck} /></label>
          <label>AI 덱 <DeckSelect decks={decks} value={foeDeck} onChange={setFoeDeck} /></label>
        </div>
        {[myDeck, foeDeck].map((id) => {
          const d = decks.find((x) => x.id === id);
          return d?.problems.length ? <p key={id} className="warn small">{d.name}: {d.problems.join(', ')}</p> : null;
        })}
        <button className="primary" disabled={!ok(myDeck) || !ok(foeDeck)} onClick={start}>대결 시작</button>
      </div>
    );
  }

  const shown = anim ? anim.next : game;
  const view = anim ? anim.prev : game;
  const struck = !anim || anim.phase === 'clash' || anim.phase === 'hit';
  const lifeShown = anim && anim.phase !== 'hit' ? anim.prev : shown;
  const c = anim ? anim.next.history[0] : undefined;
  const names: [string, string] = [shown.players[0].name, shown.players[1].name];
  const over = !anim && game.winner !== null;
  const busy = !!anim;
  const me = view.players[0];
  const hand = anim ? me.hand.filter((h) => h.iid !== anim.mine) : me.hand;
  const res = resultText(anim ? (struck ? c : undefined) : game.history[0]);

  /** 화면에 그릴 필드 줄: 연출 중이면 이번에 낸 카드까지, 맞붙은 뒤엔 깎인 체력 */
  const lineOf = (side: 0 | 1): { u: DuelUnit; dead: boolean; hidden: boolean; flip: boolean }[] => {
    if (!anim) return game.players[side].line.map((u) => ({ u, dead: false, hidden: false, flip: false }));
    return stagedLine(anim, side).map((u, i) => {
      const f = i === 0 ? c!.fronts[side] : null;
      const hp = struck && f ? f.after : u.hp;
      const newFoe = side === 1 && u.iid === c!.playedIid[1];
      return { u: { ...u, hp }, dead: struck && !!f && f.after <= 0, hidden: newFoe && anim.phase === 'launch', flip: newFoe && anim.phase === 'reveal' };
    });
  };

  const submit = (mine: string | null) => {
    if (over || busy) return;
    const ai = duelAiPick(game, 1);
    const next = playRound(game, [mine, ai]);
    setPick(null);
    if (!settings.effects) {
      setGame(next);
      if (settings.sound) playSound(next.history[0].lifeLost[0] ? 'hurt' : 'play', settings.volume);
      return;
    }
    const from = mine ? document.querySelector(`[data-iid="${CSS.escape(mine)}"]`)?.getBoundingClientRect() ?? null : null;
    setAnim({ prev: game, next, phase: 'launch', mine, from });
  };

  const full = !lineOpen(view, me);

  return (
    <div className="page duel">
      <div className="squad-top">
        <h2 style={{ margin: 0 }}>🧪 한 장 대결 · {anim ? anim.prev.round : over ? game.round - 1 : game.round}턴</h2>
        <button onClick={() => { setAnim(null); setGame(null); setPick(null); }}>그만하기</button>
      </div>

      <div data-bar="1">
        <Bar name={names[1]} life={lifeShown.players[1].life} max={R.life} power={view.players[1].power} hand={view.players[1].hand.length} deck={view.players[1].deck.length} />
      </div>

      <div className="duel-field" key={anim ? `a${anim.prev.round}` : `s${game.round}`}>
        <Line who="AI" side="foe" units={lineOf(1)} />
        <div className={`duel-result ${res.cls} ${anim && struck ? 'pop' : ''}`} key={res.text}>{res.text || (game.history.length || anim ? '…' : '손패에서 캐릭터를 내거나, 빈손으로 힘을 모으세요.')}</div>
        <Line who="나" side="mine" units={lineOf(0)} />
      </div>

      {over ? (
        <div className="box center">
          <h2>{game.winner === 'draw' ? '무승부' : game.winner === 0 ? '승리!' : '패배'}</h2>
          <p className="small">나 {game.players[0].life} · AI {game.players[1].life}</p>
          <button className="primary" onClick={start}>다시 하기</button>{' '}
          <button onClick={() => setGame(null)}>덱 바꾸기</button>
        </div>
      ) : (
        <div className="row center">
          <button className="primary" disabled={!pick || busy} onClick={() => pick && submit(pick)}>
            {busy ? '대결 중…' : pick ? '이 카드 내기!' : full ? '줄이 꽉 찼어요' : '낼 카드를 고르세요'}
          </button>
          <button disabled={busy} onClick={() => submit(null)}>{full ? '그대로 싸우기' : '빈손으로 힘 모으기'}</button>
        </div>
      )}

      <div data-bar="0">
        <Bar name={names[0]} life={lifeShown.players[0].life} max={R.life} power={me.power} hand={me.hand.length} deck={me.deck.length} />
      </div>
      <div className="duel-hand">
        {hand.map((h) => (
          <div key={h.iid} data-iid={h.iid} className={!anim && !over && h.iid === lastDrawn ? 'duel-drawn' : ''}>
            <CardView
              card={h.card}
              size="sm"
              selected={pick === h.iid}
              dim={!canPlay(view, me, h.card)}
              glow={!over && !busy && canPlay(view, me, h.card)}
              onClick={over || busy || !canPlay(view, me, h.card) ? undefined : () => setPick(pick === h.iid ? null : h.iid)}
            />
          </div>
        ))}
      </div>

      {game.history.length > 0 && (
        <details className="duel-log">
          <summary>지난 턴 기록 ({game.history.length})</summary>
          <ul>{game.history.map((h) => <li key={h.round}>{clashLine(h, names)}</li>)}</ul>
        </details>
      )}
    </div>
  );
}

/** 한쪽 필드 줄: 맨 앞 카드는 크게, 기다리는 카드는 작게 뒤에 */
function Line({ who, side, units }: { who: string; side: 'foe' | 'mine'; units: { u: DuelUnit; dead: boolean; hidden: boolean; flip: boolean }[] }) {
  return (
    <div className={`duel-line ${side}`}>
      {units.length === 0 && (
        <div className="duel-slot">
          <div className="duel-empty">✋<br />빈 필드</div>
          <small>{who} · 비었음</small>
        </div>
      )}
      {units.map(({ u, dead, hidden, flip }, i) => (
        <div key={u.iid} className={`duel-slot ${i === 0 ? 'front' : 'wait'}`} data-unit={u.iid}>
          {hidden ? (
            <div className={`duel-cardback duel-drop ${i ? 'sm' : ''}`}>?</div>
          ) : (
            <div className={`${flip ? 'reveal' : ''} ${dead ? 'duel-dead' : ''}`}>
              <CardView card={u.card} size={i === 0 ? 'md' : 'sm'} health={Math.max(0, u.hp)} maxHealth={u.card.health} />
            </div>
          )}
          <small>{i === 0 ? `${who} · ${dead ? '쓰러짐' : '맨 앞'}` : `대기 ${i}`}</small>
        </div>
      ))}
    </div>
  );
}

function Bar({ name, life, max, power, hand, deck }: { name: string; life: number; max: number; power: number; hand: number; deck: number }) {
  return (
    <div className="squad-bar duel-bar">
      <b>{name}</b> · ❤️ {life}/{max}
      <span className="duel-life"><span style={{ width: `${(life / max) * 100}%` }} /></span>
      <b className="duel-power">⚡ {power}</b> · 손패 {hand} · 덱 {deck}
    </div>
  );
}

function DeckSelect({ decks, value, onChange }: { decks: DeckChoice[]; value: string; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {decks.map((d) => (
        <option key={d.id} value={d.id}>{d.name}{d.problems.length ? ' (조건 미달)' : ''}</option>
      ))}
    </select>
  );
}
