// SPDX-License-Identifier: AGPL-3.0-or-later
// 한 장 대결(실험실): 캐릭터 카드만, 매 턴 서로 한 장씩 동시에 내서 맞붙는 최소 규칙 화면.
import { useMemo, useState } from 'react';
import { useBack } from './back';
import { canAfford, clashLine, createDuel, DUEL_RULES, duelAiPick, playRound, validateDuelDeck, type DuelState } from '../engine/duel';
import type { Card } from '../engine/types';
import { SQUAD_CHAR_DECKS } from '../data/squadSamples';
import { useApp } from '../store/store';
import { CardView } from './CardView';
import { cardMap } from './lookup';

interface DeckChoice {
  id: string;
  name: string;
  cards: Card[];
  problems: string[];
}

const R = DUEL_RULES;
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
    return [...SQUAD_CHAR_DECKS.map((d) => ({ id: d.id, name: `샘플: ${d.name}`, cards: d.cards, problems: [] })), ...mine];
  }, [app]);
  const [myDeck, setMyDeck] = useState(SQUAD_CHAR_DECKS[0].id);
  const [foeDeck, setFoeDeck] = useState(SQUAD_CHAR_DECKS[1].id);
  const [game, setGame] = useState<DuelState | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  useBack(!!pick, () => setPick(null));

  const start = () => {
    const a = decks.find((d) => d.id === myDeck)!;
    const b = decks.find((d) => d.id === foeDeck)!;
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

  const [me, foe] = game.players;
  const last = game.history[0];
  const names: [string, string] = [me.name, foe.name];
  const over = game.winner !== null;

  const submit = (mine: string | null) => {
    if (over) return;
    const ai = duelAiPick(game, 1);
    setGame(playRound(game, [mine, ai]));
    setPick(null);
  };
  const lastText = !last
    ? ''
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
        <h2 style={{ margin: 0 }}>🧪 한 장 대결 · {over ? game.round - 1 : game.round}턴</h2>
        <button onClick={() => { setGame(null); setPick(null); }}>그만하기</button>
      </div>

      <Bar name={foe.name} life={foe.life} max={R.life} power={foe.power} hand={foe.hand.length} deck={foe.deck.length} />

      <div className="duel-arena">
        {last ? (
          <>
            <Played who="AI" card={last.cards[1]} left={last.left[1]} />
            <div className={`duel-result ${last.winner === 0 ? 'win' : last.winner === 1 ? 'lose' : ''}`}>{lastText}</div>
            <Played who="나" card={last.cards[0]} left={last.left[0]} />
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
          <button className="primary" disabled={!pick} onClick={() => pick && submit(pick)}>
            {pick ? '이 카드로 대결!' : '낼 카드를 고르세요'}
          </button>
          <button onClick={() => submit(null)}>빈손으로 힘 모으기</button>
        </div>
      )}

      <Bar name={me.name} life={me.life} max={R.life} power={me.power} hand={me.hand.length} deck={me.deck.length} />
      <div className="duel-hand">
        {me.hand.map((h) => (
          <CardView
            key={h.iid}
            card={h.card}
            size="sm"
            selected={pick === h.iid}
            dim={!canAfford(me, h.card)}
            glow={!over && canAfford(me, h.card)}
            onClick={over || !canAfford(me, h.card) ? undefined : () => setPick(pick === h.iid ? null : h.iid)}
          />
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

function Played({ who, card, left }: { who: string; card: Card | null; left: number }) {
  if (!card)
    return (
      <div className="duel-slot">
        <div className="duel-empty">✋<br />빈손</div>
        <small>{who} · 힘 모음</small>
      </div>
    );
  return (
    <div className="duel-slot">
      <CardView card={card} health={Math.max(0, left)} maxHealth={card.health} dim={left <= 0} />
      <small>{who} · {left <= 0 ? '쓰러짐' : '버팀'}</small>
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
