// SPDX-License-Identifier: AGPL-3.0-or-later
// 한 장 대결(실험실): 캐릭터 카드만, 매 턴 서로 한 장씩 동시에 내서 맞붙는 최소 규칙 화면.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useBack } from './back';
import { canAfford, clashLine, createDuel, isCharacter, DUEL_RULES, duelAiPick, playRound, validateDuelDeck, type DuelState } from '../engine/duel';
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
  '매 턴 두 사람이 손패에서 캐릭터 한 장씩 몰래 골라 동시에 공개해요. 카드를 내려면 코스트만큼 힘을 써요.',
  '카드를 안 내고 빈손으로 힘을 모을 수도 있어요. 대신 상대가 카드를 내면 그대로 맞아서 그 카드 공격력만큼 생명력을 잃어요.',
  '두 카드가 서로 공격력만큼 상대 카드 체력을 깎아요.',
  '한쪽만 살아남으면 그쪽이 이기고, 진 사람은 살아남은 카드의 공격력만큼 생명력을 잃어요. 둘 다 살거나 둘 다 쓰러지면 무승부예요.',
  '낸 카드는 버려지고, 카드를 낸 사람만 한 장 뽑아요.',
  `상대 생명력을 0으로 만들면 승리. 누군가 낼 카드가 떨어지거나 ${R.maxRounds}턴이 지나면 생명력이 많은 쪽이 이겨요.`,
  '지금은 코스트·공격력·체력만 써요. 키워드·효과·속성은 아직 아무 일도 하지 않아요.',
];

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
  const mySlot = useRef<HTMLDivElement>(null);
  const foeSlot = useRef<HTMLDivElement>(null);
  const myBar = useRef<HTMLDivElement>(null);
  const foeBar = useRef<HTMLDivElement>(null);
  const [lastDrawn, setLastDrawn] = useState<string | null>(null);

  // 단계 진행: 내기(카드가 날아감) → 공개(뒤집기) → 맞부딪침 → 생명력 피해 → 끝
  useEffect(() => {
    if (!anim) return;
    const c = anim.next.history[0];
    const dur = { launch: 520, reveal: 620, clash: 760, hit: 700, done: 0 }[anim.phase];
    const nextPhase: Record<Phase, Phase | null> = { launch: 'reveal', reveal: 'clash', clash: c.winner !== null ? 'hit' : 'done', hit: 'done', done: null };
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
    const mid = (el: Element | null) => {
      const r = el?.getBoundingClientRect();
      return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
    };
    const cardEl = (slot: RefObject<HTMLDivElement | null>) => slot.current?.querySelector('.card, .duel-empty, .duel-cardback') ?? null;
    if (anim.phase === 'launch') {
      // 손패에서 필드로 날아가기
      const el = cardEl(mySlot);
      const to = el?.getBoundingClientRect();
      if (el && to && anim.from) {
        const dx = anim.from.left + anim.from.width / 2 - (to.left + to.width / 2);
        const dy = anim.from.top + anim.from.height / 2 - (to.top + to.height / 2);
        const sc = anim.from.width / to.width;
        el.animate(
          [
            { transform: `translate(${dx}px, ${dy}px) scale(${sc})`, opacity: 0.9 },
            { transform: `translate(${dx * 0.3}px, ${dy * 0.3 - 30}px) scale(1.12) rotate(-4deg)`, opacity: 1, offset: 0.6 },
            { transform: 'translate(0,0) scale(1)', opacity: 1 },
          ],
          { duration: 420, easing: 'cubic-bezier(.2,.8,.3,1)' },
        );
      }
      sfx('play');
    } else if (anim.phase === 'reveal') {
      const p = mid(cardEl(foeSlot));
      if (p && c.cards[1]) burst('sparkle', p.x, p.y, ELEMENT_COLOR[c.cards[1].element], power);
      sfx('summon');
    } else if (anim.phase === 'clash') {
      const slots = [mySlot, foeSlot] as const;
      let hitAt = 0;
      c.cards.forEach((card, i) => {
        if (!card) return;
        const from = cardEl(slots[i]);
        const target = cardEl(slots[1 - i]);
        const fr = from?.getBoundingClientRect();
        const tr = target?.getBoundingClientRect();
        if (from && fr && tr) hitAt = Math.max(hitAt, lunge(from, tr, fr, Math.round(60 + 40 * power)));
      });
      const t = setTimeout(() => {
        c.cards.forEach((card, i) => {
          if (!card) return;
          const fx = resolveFx(card, app.cardFx);
          const target = cardEl(slots[1 - i]);
          const p = mid(target);
          if (p) {
            burst(fx.effect, p.x, p.y, ELEMENT_COLOR[card.element], power);
            if (c.cards[1 - i]) floatText(p.x, p.y - 20, `-${card.attack}`, 'dmg');
          }
          shake(target, power);
          sfx(fx.sound);
        });
        if (c.cards[0] && c.cards[1] && c.left.some((l) => l <= 0)) setTimeout(() => sfx('death'), 220);
      }, hitAt);
      return () => clearTimeout(t);
    } else if (anim.phase === 'hit' && c.winner !== null) {
      // 살아남은 카드가 진 사람의 생명력을 때림
      const slot = c.winner === 0 ? mySlot : foeSlot;
      const bar = c.winner === 0 ? foeBar.current : myBar.current;
      const from = cardEl(slot);
      const fr = from?.getBoundingClientRect();
      const br = bar?.getBoundingClientRect();
      const hitAt = from && fr && br ? lunge(from, br, fr, Math.round(70 + 50 * power)) : 0;
      const t = setTimeout(() => {
        const p = mid(bar);
        if (p) {
          burst('impact', p.x, p.y, '#ff6a5a', power * 1.2);
          floatText(p.x, p.y, `-${c.damage}`, 'big');
        }
        shake(bar, power * 1.4);
        sfx('hurt');
      }, hitAt);
      return () => clearTimeout(t);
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

  // 연출 중이면 이전 상태를 보여 주다가 단계에 맞춰 결과를 드러냅니다
  const view = anim ? anim.prev : game;
  const shown = anim ? anim.next : game;
  const lifeFrom = anim && anim.phase !== 'hit' && anim.phase !== 'done' ? anim.prev : shown;
  const [me, foe] = shown.players;
  const last = shown.history[0];
  const names: [string, string] = [me.name, foe.name];
  const over = !anim && game.winner !== null;
  const busy = !!anim;
  const hand = anim ? view.players[0].hand.filter((h) => h.iid !== anim.mine) : me.hand;
  const handOwner = anim ? view.players[0] : me;
  const struck = !anim || anim.phase === 'clash' || anim.phase === 'hit' || anim.phase === 'done';

  const submit = (mine: string | null) => {
    if (over || busy) return;
    const ai = duelAiPick(game, 1);
    const next = playRound(game, [mine, ai]);
    setPick(null);
    if (!settings.effects) {
      setGame(next);
      if (settings.sound) playSound(next.history[0].winner === 1 ? 'hurt' : 'play', settings.volume);
      return;
    }
    const from = mine ? document.querySelector(`[data-iid="${CSS.escape(mine)}"]`)?.getBoundingClientRect() ?? null : null;
    setAnim({ prev: game, next, phase: 'launch', mine, from });
  };

  const lastText = !last
    ? ''
    : !struck
      ? '…'
      : last.winner === 0
        ? `이겼어요! AI -${last.damage}`
        : last.winner === 1
          ? `졌어요… 나 -${last.damage}`
          : !last.cards[0] && !last.cards[1]
            ? '둘 다 힘을 모았어요'
            : '무승부';

  return (
    <div className="page duel">
      <div className="squad-top">
        <h2 style={{ margin: 0 }}>🧪 한 장 대결 · {anim ? anim.prev.round : over ? game.round - 1 : game.round}턴</h2>
        <button onClick={() => { setAnim(null); setGame(null); setPick(null); }}>그만하기</button>
      </div>

      <div ref={foeBar}>
        <Bar name={foe.name} life={lifeFrom.players[1].life} max={R.life} power={(anim ? view : shown).players[1].power} hand={(anim ? view : shown).players[1].hand.length} deck={(anim ? view : shown).players[1].deck.length} />
      </div>

      <div className="duel-arena" key={anim ? `a${anim.prev.round}` : `s${shown.round}`}>
        {last && (anim || game.history.length) ? (
          <>
            <Played who="AI" card={last.cards[1]} left={last.left[1]} struck={struck} hidden={anim?.phase === 'launch'} flip={anim?.phase === 'reveal'} slotRef={foeSlot} drop={anim?.phase === 'launch'} />
            <div className={`duel-result ${struck && last.winner === 0 ? 'win' : struck && last.winner === 1 ? 'lose' : ''} ${anim ? 'pop' : ''}`} key={lastText}>{lastText}</div>
            <Played who="나" card={last.cards[0]} left={last.left[0]} struck={struck} slotRef={mySlot} />
          </>
        ) : (
          <p className="muted">손패에서 캐릭터 한 장을 골라 내거나, 빈손으로 힘을 모으세요. AI도 동시에 몰래 골라요.</p>
        )}
      </div>

      {over ? (
        <div className="box center">
          <h2>{game.winner === 'draw' ? '무승부' : game.winner === 0 ? '승리!' : '패배'}</h2>
          <p className="small">나 {me.life} · AI {foe.life}</p>
          <button className="primary" onClick={start}>다시 하기</button>{' '}
          <button onClick={() => setGame(null)}>덱 바꾸기</button>
        </div>
      ) : (
        <div className="row center">
          <button className="primary" disabled={!pick || busy} onClick={() => pick && submit(pick)}>
            {busy ? '대결 중…' : pick ? '이 카드로 대결!' : '낼 카드를 고르세요'}
          </button>
          <button disabled={busy} onClick={() => submit(null)}>빈손으로 힘 모으기</button>
        </div>
      )}

      <div ref={myBar}>
        <Bar name={me.name} life={lifeFrom.players[0].life} max={R.life} power={handOwner.power} hand={handOwner.hand.length} deck={handOwner.deck.length} />
      </div>
      <div className="duel-hand">
        {hand.map((h) => (
          <div key={h.iid} data-iid={h.iid} className={!anim && !over && h.iid === lastDrawn ? 'duel-drawn' : ''}>
            <CardView
              card={h.card}
              size="sm"
              selected={pick === h.iid}
              dim={!canAfford(handOwner, h.card)}
              glow={!over && !busy && canAfford(handOwner, h.card)}
              onClick={over || busy || !canAfford(handOwner, h.card) ? undefined : () => setPick(pick === h.iid ? null : h.iid)}
            />
          </div>
        ))}
      </div>

      {game.history.length > 0 && (
        <details className="duel-log">
          <summary>지난 턴 기록 ({game.history.length})</summary>
          <ul>{game.history.map((c) => <li key={c.round}>{clashLine(c, names)}</li>)}</ul>
        </details>
      )}
    </div>
  );
}

function Played({ who, card, left, struck, hidden, flip, drop, slotRef }: { who: string; card: Card | null; left: number; struck: boolean; hidden?: boolean; flip?: boolean; drop?: boolean; slotRef?: RefObject<HTMLDivElement | null> }) {
  if (!card)
    return (
      <div className="duel-slot" ref={slotRef}>
        <div className={`duel-empty ${drop ? 'duel-drop' : ''}`}>✋<br />빈손</div>
        <small>{who} · 힘 모음</small>
      </div>
    );
  if (hidden)
    return (
      <div className="duel-slot" ref={slotRef}>
        <div className="duel-cardback duel-drop">?</div>
        <small>{who} · …</small>
      </div>
    );
  const dead = struck && left <= 0;
  return (
    <div className="duel-slot" ref={slotRef}>
      <div className={`${flip ? 'reveal' : ''} ${dead ? 'duel-dead' : ''}`}>
        <CardView card={card} health={struck ? Math.max(0, left) : card.health} maxHealth={card.health} />
      </div>
      <small>{who} · {!struck ? '…' : dead ? '쓰러짐' : '버팀'}</small>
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
