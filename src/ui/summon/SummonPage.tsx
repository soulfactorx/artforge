// SPDX-License-Identifier: AGPL-3.0-or-later
// 소환 대전 준비: 덱 고르기·편집, AI 난이도 → 대전
import { useMemo, useState } from 'react';
import { Rng } from '../../game/rng';
import { SAMPLE_HEROES } from '../../game/samples';
import { allHeroes, useApp } from '../../store/store';
import { autoDeck, buildDeck, DECK_SIZE, MAX_COPIES, validateDeck, type DeckEntry } from '../../summon/card';
import { AI_LEVEL_NAME, type SummonAiLevel } from '../../summon/ai';
import { createGame, SUMMON_RULES, type SummonState } from '../../summon/engine';
import { SAMPLE_DECKS, sampleDeckEntries } from '../../summon/samples';
import { DeckEditor } from './DeckEditor';
import { deckActions, MAX_DECKS, useDecks, type SavedDeck } from './decks';
import { clearSummonSave, loadSummonSave, type LogLine } from './save';
import { SummonBattle } from './SummonBattle';

const FOE_NAMES = ['떠돌이 소환사', '골목 소환사', '새벽 소환사', '바닷가 소환사', '숲속 소환사', '밤하늘 소환사'];

export function SummonPage() {
  const app = useApp();
  const decks = useDecks();
  const heroes = useMemo(() => allHeroes(app), [app]);
  const heroMap = useMemo(() => new Map(heroes.map((h) => [h.id, h])), [heroes]);
  const [editing, setEditing] = useState<SavedDeck | 'new' | null>(null);
  const [game, setGame] = useState<{ state: SummonState; level: SummonAiLevel; foeLabel: string; log?: LogLine[] } | null>(null);
  const [saved, setSaved] = useState(() => loadSummonSave());

  /** 저장한 덱이 없을 때 쓰는 기본 덱(내 사진 캐릭터가 12명 이상이면 그걸로) */
  const starter: DeckEntry[] = useMemo(() => {
    const mine = app.heroes;
    return autoDeck(mine.length * MAX_COPIES >= DECK_SIZE ? mine : heroes);
  }, [app.heroes, heroes]);
  const active = decks.decks.find((d) => d.id === decks.activeId) ?? null;
  const entries = active?.entries ?? starter;
  const problems = validateDeck(entries, (id) => heroMap.has(id));

  const start = () => {
    clearSummonSave();
    setSaved(null);
    const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
    const rng = new Rng(seed);
    const myDeck = buildDeck(entries, heroMap);
    let foeDeck;
    let foeLabel: string;
    let foeName = rng.pick(FOE_NAMES);
    if (decks.foeDeck === 'mirror') {
      foeDeck = buildDeck(entries, heroMap);
      foeLabel = '거울 덱';
      foeName = '거울 소환사';
    } else {
      const sd = SAMPLE_DECKS.find((d) => d.id === decks.foeDeck) ?? rng.pick(SAMPLE_DECKS);
      foeDeck = buildDeck(sampleDeckEntries(sd), SAMPLE_HEROES);
      foeLabel = `${sd.icon} ${sd.name}`;
    }
    setGame({ state: createGame({ name: 'A', deck: myDeck }, { name: foeName, isAI: true, deck: foeDeck }, rng.int(1e9)), level: decks.level, foeLabel });
  };

  if (game)
    return (
      <SummonBattle
        key={game.state.rng + ':' + game.state.turn}
        initial={game.state}
        initialLog={game.log}
        heroes={heroMap}
        level={game.level}
        foeLabel={game.foeLabel}
        tutorial={!decks.tutorialSeen}
        onTutorialDone={() => deckActions.setTutorialSeen(true)}
        onExit={() => {
          setGame(null);
          setSaved(loadSummonSave());
        }}
        onRematch={start}
      />
    );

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
        캐릭터 {DECK_SIZE}장으로 짠 덱으로 겨뤄요. 소환력으로 4칸 무대에 캐릭터를 소환하고, 상대 소환사의 HP {SUMMON_RULES.leaderHp}을 먼저 0으로 만들면 이겨요.
      </p>
      {saved && (
        <div className="panel resume">
          <div className="grow">
            <b>이어하기</b>
            <div className="small muted">
              {saved.state.players[1].name} ({saved.foeLabel}, {AI_LEVEL_NAME[saved.level]}) · 라운드 {Math.ceil(saved.state.turn / 2)} · 나 ❤{saved.state.players[0].hp} / 상대 ❤{saved.state.players[1].hp}
            </div>
          </div>
          <button className="primary" onClick={() => setGame({ state: saved.state, level: saved.level, foeLabel: saved.foeLabel, log: saved.log })}>
            이어하기
          </button>
          <button className="ghost small" onClick={() => (clearSummonSave(), setSaved(null))}>
            버리기
          </button>
        </div>
      )}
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
        {(['easy', 'normal', 'hard'] as SummonAiLevel[]).map((lv) => (
          <button key={lv} className={decks.level === lv ? 'on' : ''} onClick={() => deckActions.setLevel(lv)}>
            {AI_LEVEL_NAME[lv]}
          </button>
        ))}
      </div>
      <p className="small muted">
        {decks.level === 'easy' ? '쉬움: 필살기와 각인을 쓰지 않고 가끔 실수해요.' : decks.level === 'normal' ? '보통: 한 수씩 가장 이득인 행동을 골라요.' : '어려움: 이번 턴 끝까지 미리 두어 보고, 다음 상대 턴의 위협까지 따져요.'}
      </p>
      <div className="foe-decks">
        {[{ id: 'random', icon: '🎲', name: '무작위 샘플 덱', text: '아래 네 덱 중 하나' }, ...SAMPLE_DECKS, { id: 'mirror', icon: '🪞', name: '거울 덱', text: '내 덱과 똑같은 덱' }].map((d) => (
          <button key={d.id} className={'deck-slot' + (decks.foeDeck === d.id ? ' on' : '')} onClick={() => deckActions.setFoeDeck(d.id)}>
            <b>
              {d.icon} {d.name}
            </b>
            <small>{d.text}</small>
          </button>
        ))}
      </div>
      <details className="panel small">
        <summary>규칙 한눈에 보기</summary>
        <ul className="hintlist">
          <li>매 턴 소환력 +1(최대 7), 기세 +1, 카드 1장. 후공은 첫 두 턴 소환력 +1.</li>
          <li>소환한 턴에는 공격할 수 없어요(💨신속은 가능). 공격하면 서로 힘만큼 피해를 주고받아요.</li>
          <li>맞섬: 바로 맞은편 칸에 적이 있으면 상대 소환사를 칠 수 없어요.</li>
          <li>⚔돌격은 맞은편 적을 쓰러뜨리면 남은 피해가 소환사에게(돌파). 🛡수호 옆 적은 고를 수 없어요(엄호, 수호끼리는 서로 지켜 주지 않음). 🧭책략은 소환할 때 기세 +1, 필살기가 싸요.</li>
          <li>각인: 손패 1장을 버리고 기세 +2(턴에 한 번). 필살기는 기세를 써요.</li>
          <li>체력이 절반 이하가 되면 각성(힘 +1, 필살기 -1). 이웃에 같은 인연 태그가 있으면 힘 +1. 10라운드부터 모든 공격 +1.</li>
          <li>카드를 길게 누르면(PC는 오른쪽 클릭) 상세보기. 손패는 칸으로 끌어서 소환할 수도 있어요.</li>
        </ul>
        <button className="ghost small" onClick={() => deckActions.setTutorialSeen(false)} disabled={!decks.tutorialSeen}>
          {decks.tutorialSeen ? '다음 대전에서 첫 대전 안내 다시 보기' : '다음 대전에서 첫 대전 안내가 나와요'}
        </button>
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
