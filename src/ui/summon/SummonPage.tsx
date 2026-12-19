// SPDX-License-Identifier: AGPL-3.0-or-later
// 소환 대전 준비: 덱 고르기·편집, AI 난이도 → 대전
import { useMemo, useState } from 'react';
import { Rng } from '../../game/rng';
import { SAMPLE_HEROES } from '../../game/samples';
import { allHeroes, useApp } from '../../store/store';
import { autoDeck, buildDeck, DECK_SIZE, MAX_COPIES, validateDeck, type DeckEntry } from '../../summon/card';
import { createGame, type SummonState } from '../../summon/engine';
import { DeckEditor } from './DeckEditor';
import { deckActions, MAX_DECKS, useDecks, type SavedDeck } from './decks';
import { SummonBattle } from './SummonBattle';

const FOE_NAMES = ['떠돌이 소환사', '골목 소환사', '새벽 소환사', '바닷가 소환사', '숲속 소환사', '밤하늘 소환사'];

export function SummonPage() {
  const app = useApp();
  const decks = useDecks();
  const heroes = useMemo(() => allHeroes(app), [app]);
  const heroMap = useMemo(() => new Map(heroes.map((h) => [h.id, h])), [heroes]);
  const [editing, setEditing] = useState<SavedDeck | 'new' | null>(null);
  const [game, setGame] = useState<SummonState | null>(null);

  /** 저장한 덱이 없을 때 쓰는 기본 덱(내 사진 캐릭터가 12명 이상이면 그걸로) */
  const starter: DeckEntry[] = useMemo(() => {
    const mine = app.heroes;
    return autoDeck(mine.length * MAX_COPIES >= DECK_SIZE ? mine : heroes);
  }, [app.heroes, heroes]);
  const active = decks.decks.find((d) => d.id === decks.activeId) ?? null;
  const entries = active?.entries ?? starter;
  const problems = validateDeck(entries, (id) => heroMap.has(id));

  const start = () => {
    const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
    const rng = new Rng(seed);
    const pool = rng.shuffle([...SAMPLE_HEROES]).slice(0, 12);
    const foeDeck = buildDeck(autoDeck(pool), pool);
    setGame(createGame({ name: 'A', deck: buildDeck(entries, heroMap) }, { name: rng.pick(FOE_NAMES), isAI: true, deck: foeDeck }, rng.int(1e9)));
  };

  if (game) return <SummonBattle key={game.rng} initial={game} heroes={heroMap} level={decks.level} onExit={() => setGame(null)} onRematch={start} />;

  if (editing)
    return (
      <DeckEditor
        heroes={heroes}
        deck={editing === 'new' ? null : editing}
        onCancel={() => setEditing(null)}
        onSave={(d) => {
          deckActions.save(d);
          setEditing(null);
        }}
      />
    );

  return (
    <div className="page summon-setup">
      <h2>✨ 소환 대전</h2>
      <p className="muted small">
        캐릭터 {DECK_SIZE}장으로 짠 덱으로 겨뤄요. 소환력으로 4칸 무대에 캐릭터를 소환하고, 상대 소환사의 HP 20을 먼저 0으로 만들면 이겨요.
      </p>
      <h3>덱</h3>
      <div className="deck-slots">
        {decks.decks.map((d) => (
          <button key={d.id} className={'deck-slot' + (d.id === active?.id ? ' on' : '')} onClick={() => deckActions.select(d.id)}>
            <b>{d.name}</b>
            <small>{d.entries.length}장</small>
          </button>
        ))}
        {!decks.decks.length && (
          <div className="deck-slot on">
            <b>기본 덱</b>
            <small>자동으로 채운 {DECK_SIZE}장</small>
          </div>
        )}
      </div>
      <div className="row">
        <button onClick={() => setEditing(active ?? { id: '', name: '내 덱', entries: starter })}>덱 편집</button>
        <button disabled={decks.decks.length >= MAX_DECKS} onClick={() => setEditing('new')}>
          새 덱
        </button>
        {active && (
          <button className="ghost danger-text" onClick={() => confirm(`'${active.name}' 덱을 지울까요?`) && deckActions.remove(active.id)}>
            덱 지우기
          </button>
        )}
      </div>
      <div className="curve small-curve" aria-label="코스트 곡선">
        {[1, 2, 3, 4, 5, 6, 7].map((c) => {
          const n = entries.filter((e) => e.cost === c).length;
          return (
            <div key={c} className="curve-col">
              <span className="small muted">{n || ''}</span>
              <i style={{ height: `${(100 * n) / 8}%` }} />
              <span className="small">⚡{c}</span>
            </div>
          );
        })}
      </div>
      <h3>상대</h3>
      <div className="tabs">
        <button className={decks.level === 'easy' ? 'on' : ''} onClick={() => deckActions.setLevel('easy')}>
          쉬움
        </button>
        <button className={decks.level === 'normal' ? 'on' : ''} onClick={() => deckActions.setLevel('normal')}>
          보통
        </button>
      </div>
      <details className="panel small">
        <summary>규칙 한눈에 보기</summary>
        <ul className="hintlist">
          <li>매 턴 소환력 +1(최대 7), 기세 +1, 카드 1장. 후공은 첫 두 턴 소환력 +1.</li>
          <li>소환한 턴에는 공격할 수 없어요(💨신속은 가능). 공격하면 서로 힘만큼 피해를 주고받아요.</li>
          <li>맞섬: 바로 맞은편 칸에 적이 있으면 상대 소환사를 칠 수 없어요.</li>
          <li>⚔돌격은 맞은편 적을 쓰러뜨리면 남은 피해가 소환사에게(돌파). 🛡수호 옆 적은 고를 수 없어요(엄호). 🧭책략은 소환할 때 기세 +1, 필살기가 싸요.</li>
          <li>각인: 손패 1장을 버리고 기세 +2(턴에 한 번). 필살기는 기세를 써요.</li>
          <li>체력이 절반 이하가 되면 각성(힘 +1, 필살기 -1). 이웃에 같은 인연 태그가 있으면 힘 +1. 10라운드부터 모든 공격 +1.</li>
        </ul>
      </details>
      <div className="row sticky">
        <span className="small muted grow">{problems.length ? '덱을 고쳐야 해요(24장, 같은 캐릭터 2장까지)' : `${active?.name ?? '기본 덱'}으로 대전`}</span>
        <button className="primary big" disabled={problems.length > 0} onClick={start}>
          대전 시작
        </button>
      </div>
    </div>
  );
}
