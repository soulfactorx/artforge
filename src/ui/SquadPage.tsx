// SPDX-License-Identifier: AGPL-3.0-or-later
// 진형 대전(실험실): 리더 없이 캐릭터가 곧 목숨인 3줄 진형 규칙을 AI와 시험해 보는 화면.
import { useEffect, useMemo, useState } from 'react';
import { useBack } from './back';
import { isUnit } from '../engine/budget';
import { needsChoice } from '../engine/designer';
import {
  applySquad,
  canSquadPlay,
  casters,
  characters,
  createSquadGame,
  emptySlots,
  locate,
  mergeTargets,
  playsLeft,
  ROW_LABEL,
  SQUAD_CHAR_RULES,
  SQUAD_RULES,
  STAGE_LABEL,
  squadAiStep,
  squadAttackTargets,
  squadPlayTargets,
  STANCE_ICON,
  STANCE_LABEL,
  stanceOf,
  validateSquadDeck,
  wearOf,
  type SquadAction,
  type SquadPlayer,
  type SquadRules,
  type SquadSlot,
  type SquadState,
  type SquadUnit,
} from '../engine/squad';
import type { Card } from '../engine/types';
import { SQUAD_CHAR_DECKS, SQUAD_DECKS } from '../data/squadSamples';
import { useApp } from '../store/store';
import { CardView } from './CardView';
import { cardMap } from './lookup';

interface DeckChoice {
  id: string;
  name: string;
  cards: Card[];
  problems: string[];
}

/** 손패 카드를 고른 뒤 남은 선택 단계 */
type Pick =
  | { kind: 'unit'; uid: string }
  | { kind: 'card'; iid: string; slot?: SquadSlot; caster?: string; onto?: string };

const CHAR_RULE_LINES = [
  '덱 20장이 모두 캐릭터예요. 리더도 에테르도 없어요. 내 턴에 카드를 2장까지 낼 수 있어요(합체도 1장).',
  '첫 캐릭터를 낸 뒤 내 필드에 캐릭터가 하나도 없으면 패배해요. 내 3번째 턴까지 한 장도 안 내면 패배해요.',
  '합체: 손패 캐릭터를 필드의 내 캐릭터 위에 겹쳐 내요. 같은 속성이거나, 한쪽이 무색이거나, ([사람] 말고) 같은 태그가 있으면 돼요. 위에 올리는 카드의 코스트가 아래 카드 이상이어야 해요.',
  `합체하면 스탯을 더하고 체력을 모두 회복해요. 키워드는 합쳐서 ${SQUAD_CHAR_RULES.mergeKeywordCap}개까지, 효과는 두 카드 것을 모두 가져요. 1번 합치면 진화, 2번이면 각성(+${SQUAD_CHAR_RULES.awakenBonus}/+${SQUAD_CHAR_RULES.awakenBonus})이고 그 이상은 안 돼요.`,
  '내 앞 3줄(전열·중열·후열), 줄마다 2칸. 앞줄이 비면 뒷줄이 자동으로 앞으로 당겨져요.',
  `⚔️ 근접은 상대 전열만, 🏹 원거리는 상대 중열만(중열이 비면 전열), 🔮 마법은 어디든(피해 ${SQUAD_CHAR_RULES.magicPenalty}). 수호가 있는 줄은 수호부터. 합체하면 위 카드의 공격 유형을 따라요.`,
  "카드에 적힌 '리더'는 캐릭터로 읽어요: 적 리더 피해는 무작위 적 캐릭터에게, 내 리더 회복은 가장 다친 내 캐릭터에게.",
  `캐릭터는 체력 +${SQUAD_CHAR_RULES.charHealthBonus}.`,
];

const RULE_LINES = [
  '리더가 없어요. 첫 캐릭터를 낸 뒤 내 필드에 캐릭터가 하나도 없으면 패배해요(소환수는 세지 않아요).',
  `내 ${SQUAD_RULES.fieldDeadline}번째 턴이 끝날 때까지 캐릭터를 한 번도 안 내면 패배해요.`,
  '내 앞 3줄(전열·중열·후열), 줄마다 2칸. 앞줄이 비면 뒷줄이 자동으로 앞으로 당겨져요.',
  `⚔️ 근접은 상대 전열만, 🏹 원거리는 상대 중열만(중열이 비면 전열), 🔮 마법은 어디든(피해 ${SQUAD_RULES.magicPenalty}). 수호가 있는 줄은 수호부터.`,
  '맞은 유닛이 공격자의 줄을 칠 수 있을 때만 반격해요(마법 유닛은 반격하지 않아요).',
  '마법 카드는 내 캐릭터 한 명이 시전하고, 그 캐릭터는 이번 턴 공격하지 못해요. 장비·버프는 캐릭터에게만.',
  "카드에 적힌 '리더'는 이 모드에서 캐릭터로 읽어요: 적 리더 피해는 무작위 적 캐릭터에게, 내 리더 회복은 가장 다친 내 캐릭터에게, 흡수는 자기 회복.",
  `캐릭터는 체력 +${SQUAD_RULES.charHealthBonus}. 낼 수 있는 캐릭터를 손에 든 채 턴을 넘기면 지쳐서 체력·공격력이 번갈아 1씩 줄어요.`,
];

export function SquadPage() {
  const app = useApp();
  const [mode, setMode] = useState<'mixed' | 'characters'>('characters');
  const rules: SquadRules = mode === 'characters' ? SQUAD_CHAR_RULES : SQUAD_RULES;
  const ruleLines = mode === 'characters' ? CHAR_RULE_LINES : RULE_LINES;
  const decks = useMemo<DeckChoice[]>(() => {
    const map = cardMap(app);
    const mine = app.decks.map((d) => {
      const cards = d.cardIds.map((id) => map.get(id)).filter((c): c is Card => !!c);
      return { id: d.id, name: d.name, cards, problems: validateSquadDeck(cards, rules) };
    });
    const samples = mode === 'characters' ? SQUAD_CHAR_DECKS : SQUAD_DECKS;
    return [...samples.map((d) => ({ id: d.id, name: `샘플: ${d.name}`, cards: d.cards, problems: [] })), ...mine];
  }, [app, mode, rules]);
  const [myDeck, setMyDeck] = useState(SQUAD_CHAR_DECKS[0].id);
  const [foeDeck, setFoeDeck] = useState(SQUAD_CHAR_DECKS[1].id);
  const switchMode = (m: 'mixed' | 'characters') => {
    setMode(m);
    const d = m === 'characters' ? SQUAD_CHAR_DECKS : SQUAD_DECKS;
    setMyDeck(d[0].id);
    setFoeDeck(d[1].id);
  };
  const [game, setGame] = useState<SquadState | null>(null);
  const [pick, setPick] = useState<Pick | null>(null);
  const [err, setErr] = useState('');
  useBack(!!pick, () => setPick(null));

  const start = () => {
    const a = decks.find((d) => d.id === myDeck)!;
    const b = decks.find((d) => d.id === foeDeck)!;
    setGame(createSquadGame(rules, { name: '나', deck: a.cards }, { name: 'AI', deck: b.cards, isAI: true }, (Date.now() >>> 0) ^ 0x5eed));
    setPick(null);
  };

  // AI 차례: 한 수씩 천천히
  useEffect(() => {
    if (!game || game.winner !== null || game.current !== 1) return;
    const t = setTimeout(() => setGame((g) => (g && g.current === 1 && g.winner === null ? applySquad(g, squadAiStep(g)) : g)), 550);
    return () => clearTimeout(t);
  }, [game]);

  if (!game) {
    const ok = (id: string) => !decks.find((d) => d.id === id)?.problems.length;
    return (
      <div className="page squad-setup">
        <h1>🧪 진형 대전 (실험)</h1>
        <p className="muted">리더 없이 캐릭터가 곧 목숨인 규칙이에요. 기본 대전 규칙과는 따로 돌아가니 마음껏 시험해 보세요.</p>
        <div className="row">
          <button className={mode === 'characters' ? 'primary' : ''} onClick={() => switchMode('characters')}>캐릭터 덱 + 합체</button>
          <button className={mode === 'mixed' ? 'primary' : ''} onClick={() => switchMode('mixed')}>섞은 덱(에테르)</button>
        </div>
        <ul className="squad-rules">{ruleLines.map((l) => <li key={l}>{l}</li>)}</ul>
        <div className="row">
          <label>내 덱 <DeckSelect decks={decks} value={myDeck} onChange={setMyDeck} /></label>
          <label>AI 덱 <DeckSelect decks={decks} value={foeDeck} onChange={setFoeDeck} /></label>
        </div>
        {[myDeck, foeDeck].map((id) => {
          const d = decks.find((x) => x.id === id);
          return d?.problems.length ? <p key={id} className="warn small">{d.name}: {d.problems.join(', ')}</p> : null;
        })}
        <button className="primary" disabled={!ok(myDeck) || !ok(foeDeck)} onClick={start}>대전 시작</button>
      </div>
    );
  }

  const me = game.players[0];
  const foe = game.players[1];
  const myTurn = game.current === 0 && game.winner === null;

  const act = (a: SquadAction) => {
    try {
      setGame(applySquad(game, a));
      setErr('');
    } catch (e) {
      setErr((e as Error).message);
    }
    setPick(null);
  };

  // 지금 고른 것에 따라 누를 수 있는 곳
  const pickCard = pick?.kind === 'card' ? me.hand.find((h) => h.iid === pick.iid) : undefined;
  const choiceNeeded = (c: Card) => c.category === 'equipment' || c.effects.some((e) => e.trigger === 'play' && needsChoice(e));
  let slotOn: (r: number, i: number) => boolean = () => false;
  let unitOn: (u: SquadUnit) => boolean = () => false;
  let prompt = myTurn ? '카드를 내거나, 공격할 내 유닛을 고르세요.' : game.winner === null ? 'AI 차례…' : '';
  if (myTurn && pick?.kind === 'unit') {
    const u = locate(game, pick.uid)?.unit;
    const ts = u ? squadAttackTargets(game, u) : [];
    unitOn = (x) => ts.some((t) => t.uid === x.uid);
    prompt = `${u?.card.name}: 공격할 적을 고르세요.`;
  } else if (myTurn && pickCard && pick?.kind === 'card') {
    const c = pickCard.card;
    const targets = squadPlayTargets(game, c);
    if (isUnit(c.category) && !pick.slot && !pick.onto) {
      const free = canSquadPlay(game, pickCard) ? emptySlots(me) : [];
      const merges = mergeTargets(game, pickCard);
      slotOn = (r, i) => free.some((s) => s.row === r && s.index === i);
      unitOn = (x) => merges.some((u) => u.uid === x.uid);
      prompt = merges.length ? `${c.name}: 빈칸에 내거나, 빛나는 내 캐릭터를 눌러 합체하세요.` : `${c.name}: 놓을 칸을 고르세요.`;
    } else if (c.category === 'spell' && c.source !== 'token' && !pick.caster) {
      const cs = casters(game, 0);
      unitOn = (x) => cs.some((u) => u.uid === x.uid);
      prompt = `${c.name}: 시전할 내 캐릭터를 고르세요(그 캐릭터는 이번 턴 공격 못 해요).`;
    } else if (targets.length) {
      unitOn = (x) => targets.includes(x.uid);
      prompt = `${c.name}: 대상을 고르세요.`;
    }
  }

  const clickHand = (iid: string) => {
    if (!myTurn) return;
    const h = me.hand.find((x) => x.iid === iid)!;
    if (!canSquadPlay(game, h) && !mergeTargets(game, h).length) return setErr(game.rules.noEther ? '이번 턴에 낼 수 있는 장수를 다 썼거나 칸이 없어요.' : '지금은 낼 수 없어요(에테르, 칸, 시전할 캐릭터를 확인하세요).');
    const c = h.card;
    const p: Pick = { kind: 'card', iid };
    // 고를 게 없으면 바로 사용
    const needCaster = c.category === 'spell' && c.source !== 'token';
    if (!isUnit(c.category) && !needCaster && !choiceNeeded(c)) return act({ type: 'play', iid });
    if (needCaster && casters(game, 0).length === 1 && !squadPlayTargets(game, c).length) return act({ type: 'play', iid, caster: casters(game, 0)[0].uid });
    setPick(pick?.kind === 'card' && pick.iid === iid ? null : p);
  };

  const finishCard = (p: Extract<Pick, { kind: 'card' }>, target?: string) => {
    const c = me.hand.find((h) => h.iid === p.iid)!.card;
    const targets = squadPlayTargets(game, c);
    if (!target && targets.length && (c.category === 'equipment' || choiceNeeded(c))) return setPick(p);
    if (p.onto) return act({ type: 'merge', iid: p.iid, onto: p.onto, target });
    act({ type: 'play', iid: p.iid, slot: p.slot, caster: p.caster, target });
  };

  const clickSlot = (r: number, i: number) => {
    if (pick?.kind !== 'card' || !slotOn(r, i)) return;
    finishCard({ ...pick, slot: { row: r, index: i } });
  };

  const clickUnit = (u: SquadUnit) => {
    if (!myTurn) return;
    if (pick && unitOn(u)) {
      if (pick.kind === 'unit') return act({ type: 'attack', uid: pick.uid, target: u.uid });
      const c = pickCard!.card;
      if (isUnit(c.category) && !pick.slot && !pick.onto) return finishCard({ ...pick, onto: u.uid });
      if (c.category === 'spell' && c.source !== 'token' && !pick.caster) return finishCard({ ...pick, caster: u.uid });
      return finishCard(pick, u.uid);
    }
    if (u.owner === 0 && squadAttackTargets(game, u).length) setPick(pick?.kind === 'unit' && pick.uid === u.uid ? null : { kind: 'unit', uid: u.uid });
  };

  const rowView = (p: SquadPlayer, r: number) => (
    <div className="squad-row" key={r}>
      <span className="squad-row-label">{ROW_LABEL[r]}</span>
      {p.rows[r].map((u, i) =>
        u ? (
          <UnitView key={u.uid} u={u} game={game} selected={pick?.kind === 'unit' && pick.uid === u.uid} on={unitOn(u)} onClick={() => clickUnit(u)} />
        ) : (
          <div key={i} className={`slot ${p.id === 0 && slotOn(r, i) ? 'on' : ''}`} onClick={() => p.id === 0 && clickSlot(r, i)}>
            {p.id === 0 && slotOn(r, i) ? '여기' : ''}
          </div>
        ),
      )}
    </div>
  );

  return (
    <div className="page squad-battle">
      <div className="squad-top">
        <PlayerBar p={foe} game={game} />
        <button onClick={() => setGame(null)}>그만하기</button>
      </div>
      <div className="squad-board">
        <div className="squad-side foe">{[2, 1, 0].map((r) => rowView(foe, r))}</div>
        <div className="squad-mid">⚔️</div>
        <div className="squad-side mine">{[0, 1, 2].map((r) => rowView(me, r))}</div>
      </div>
      <PlayerBar p={me} game={game} />
      <p className="squad-prompt">{game.winner !== null ? (game.winner === 0 ? '🎉 승리! 상대 캐릭터가 모두 쓰러졌어요.' : game.winner === 1 ? '패배… 다시 해 볼까요?' : '무승부') : prompt}{err && <span className="warn"> {err}</span>}</p>
      <div className="hand">
        {me.hand.map((h) => {
          const w = h.card.category === 'character' ? wearOf(game, h) : { attack: 0, health: 0 };
          const hp = h.card.category === 'character' ? Math.max(1, h.card.health + game.rules.charHealthBonus - w.health) : undefined;
          return (
            <CardView
              key={h.iid}
              card={h.card}
              size="md"
              attack={w.attack ? Math.max(0, h.card.attack - w.attack) : undefined}
              health={hp}
              badges={[...(isUnit(h.card.category) ? [`${STANCE_ICON[stanceOf(h.card)]}${STANCE_LABEL[stanceOf(h.card)]}`] : []), ...(h.wear ? ['😮‍💨지침'] : [])]}
              glow={myTurn && (canSquadPlay(game, h) || mergeTargets(game, h).length > 0)}
              selected={pick?.kind === 'card' && pick.iid === h.iid}
              dim={!myTurn || !(canSquadPlay(game, h) || mergeTargets(game, h).length > 0)}
              onClick={() => clickHand(h.iid)}
            />
          );
        })}
      </div>
      <div className="row center">
        {pick && <button onClick={() => setPick(null)}>선택 취소</button>}
        {game.winner === null ? (
          <button className="primary" disabled={!myTurn} onClick={() => act({ type: 'endTurn' })}>턴 종료</button>
        ) : (
          <button className="primary" onClick={start}>다시 하기</button>
        )}
      </div>
      <details className="squad-log">
        <summary>기록과 규칙</summary>
        <ul className="squad-rules">{(game.rules.deckMode === 'characters' ? CHAR_RULE_LINES : RULE_LINES).map((l) => <li key={l}>{l}</li>)}</ul>
        <div className="log">{[...game.log].reverse().map((l, i) => <div key={i}>{l}</div>)}</div>
      </details>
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

function PlayerBar({ p, game }: { p: SquadPlayer; game: SquadState }) {
  const chars = characters(p).length;
  const res = game.rules.noEther ? `🃏 남은 장수 ${game.current === p.id ? Math.max(0, playsLeft(game, p)) : game.rules.playsPerTurn}/${game.rules.playsPerTurn}` : `💧 ${p.ether}/${p.maxEther}`;
  return (
    <div className="squad-bar">
      <b>{p.name}</b> · 캐릭터 {chars}명{!p.fielded ? ' (아직 안 냄)' : ''} · {res} · 손패 {p.hand.length} · 덱 {p.deck.length}
    </div>
  );
}

function UnitView({ u, game, selected, on, onClick }: { u: SquadUnit; game: SquadState; selected: boolean; on: boolean; onClick: () => void }) {
  const badges = [`${STANCE_ICON[u.stance]}${STANCE_LABEL[u.stance]}`, u.isChar ? '👤캐릭터' : '🐾소환수'];
  if (u.stage) badges.push(`🧬${STAGE_LABEL[u.stage] ?? '각성'}`);
  if (u.barrier) badges.push('🛡️방벽');
  if (u.frozenUntil >= game.turn) badges.push('❄️빙결');
  if (u.owner === game.current && u.actedTurn === game.turn) badges.push('💤');
  return (
    <div className={`squad-unit ${u.isChar ? 'is-char' : ''}`}>
      <CardView card={u.card} size="sm" attack={u.attack} health={u.health} maxHealth={u.maxHealth} badges={badges} selected={selected} highlight={on} onClick={onClick} />
    </div>
  );
}
