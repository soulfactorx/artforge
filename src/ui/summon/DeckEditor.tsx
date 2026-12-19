// SPDX-License-Identifier: AGPL-3.0-or-later
// 소환 대전 덱 편집: 캐릭터를 골라 등급(코스트 1~7)을 정해 24장을 채웁니다.
import { useMemo, useState } from 'react';
import { ROLE_INFO } from '../../game/hero';
import { SKILLS } from '../../game/skills';
import { traitText } from '../../game/traits';
import type { Hero } from '../../game/types';
import { autoDeck, DECK_SIZE, heroToCard, MAX_COPIES, MAX_COST, MIN_COST, suggestedCost, validateDeck, type DeckEntry } from '../../summon/card';
import { SUMMON_SKILLS } from '../../summon/engine';
import { SummonCardView } from './SummonCardView';
import { newDeckId, type SavedDeck } from './decks';

export const SUMMON_ROLE_TEXT: Record<string, string> = {
  striker: '돌파: 맞은편 적을 쓰러뜨리면 남은 피해가 상대 소환사에게',
  guardian: '엄호: 이웃 칸 아군을 공격하려면 이 캐릭터부터 쓰러뜨려야 함',
  tactician: '지략: 소환할 때 기세 +1, 필살기 기세 -1',
};

interface Props {
  heroes: Hero[];
  deck: SavedDeck | null;
  onSave: (d: SavedDeck) => void;
  onCancel: () => void;
}

const COSTS = Array.from({ length: MAX_COST - MIN_COST + 1 }, (_, i) => i + MIN_COST);

export function DeckEditor({ heroes, deck, onSave, onCancel }: Props) {
  const [name, setName] = useState(deck?.name ?? '새 덱');
  const [entries, setEntries] = useState<DeckEntry[]>(deck?.entries ?? []);
  const [pick, setPick] = useState<Hero | null>(null);
  const [cost, setCost] = useState(3);
  const [filter, setFilter] = useState<'all' | 'mine'>('all');
  const byId = useMemo(() => new Map(heroes.map((h) => [h.id, h])), [heroes]);
  const count = (id: string) => entries.filter((e) => e.heroId === id).length;
  const curve = COSTS.map((c) => entries.filter((e) => e.cost === c).length);
  const maxBar = Math.max(4, ...curve);
  const problems = validateDeck(entries, (id) => byId.has(id));
  const full = entries.length >= DECK_SIZE;
  const shown = heroes.filter((h) => filter === 'all' || h.source === 'photo');
  const sorted = [...entries].map((e, i) => ({ e, i })).sort((a, b) => a.e.cost - b.e.cost || a.e.heroId.localeCompare(b.e.heroId));

  const add = () => {
    if (!pick || full || count(pick.id) >= MAX_COPIES) return;
    setEntries([...entries, { heroId: pick.id, cost }]);
    setPick(null);
  };
  const auto = () => {
    const mine = heroes.filter((h) => h.source === 'photo');
    const pool = mine.length >= DECK_SIZE / MAX_COPIES ? mine : heroes;
    setEntries(autoDeck(pool));
  };

  return (
    <div className="page deck-editor">
      <div className="row between">
        <input className="deck-name" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} aria-label="덱 이름" />
        <b className={entries.length === DECK_SIZE ? 'good-text' : 'muted'}>
          {entries.length}/{DECK_SIZE}장
        </b>
      </div>
      <div className="curve" aria-label="코스트 곡선">
        {COSTS.map((c, i) => (
          <div key={c} className="curve-col">
            <span className="small muted">{curve[i] || ''}</span>
            <i style={{ height: `${(100 * curve[i]) / maxBar}%` }} />
            <span className="small">⚡{c}</span>
          </div>
        ))}
      </div>
      {sorted.length > 0 ? (
        <div className="deck-list">
          {sorted.map(({ e, i }) => {
            const h = byId.get(e.heroId);
            return (
              <button key={i} className="deck-chip" onClick={() => setEntries(entries.filter((_, j) => j !== i))} title="눌러서 빼기">
                <span className="cost">⚡{e.cost}</span> {h?.name ?? '(없는 캐릭터)'} ✕
              </button>
            );
          })}
        </div>
      ) : (
        <p className="muted small">아래에서 캐릭터를 눌러 등급을 고르고 덱에 넣어요. '자동으로 채우기'로 바로 시작할 수도 있어요.</p>
      )}
      <div className="row">
        <button onClick={auto}>자동으로 채우기</button>
        <button className="ghost" onClick={() => setEntries([])} disabled={!entries.length}>
          비우기
        </button>
        <div className="tabs small" style={{ marginLeft: 'auto' }}>
          <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>
            전체
          </button>
          <button className={filter === 'mine' ? 'on' : ''} onClick={() => setFilter('mine')}>
            내 사진
          </button>
        </div>
      </div>
      {pick && (
        <div className="panel pick-panel">
          <div className="pick-top">
            <SummonCardView card={heroToCard(pick, cost)} hero={pick} />
            <div>
              <b>{pick.name}</b>
              <div className="small muted">추천 등급 ⚡{suggestedCost(pick)} · 덱에 {count(pick.id)}/{MAX_COPIES}장</div>
              <div className="cost-pick">
                {COSTS.map((c) => {
                  const k = heroToCard(pick, c);
                  return (
                    <button key={c} className={c === cost ? 'on' : ''} onClick={() => setCost(c)}>
                      ⚡{c}
                      <small>
                        {k.atk}/{k.hp}
                        {k.swift ? '💨' : ''}
                      </small>
                    </button>
                  );
                })}
              </div>
              <div className="small">
                {ROLE_INFO[pick.role].icon} {SUMMON_ROLE_TEXT[pick.role]}
              </div>
              <div className="small">
                {SKILLS[pick.skill].icon} {SKILLS[pick.skill].name} (기세 {SUMMON_SKILLS[pick.skill].cost}): {SUMMON_SKILLS[pick.skill].text}
              </div>
              {pick.trait && <div className="small">✧ {traitText(heroToCard(pick, cost).trait!)}</div>}
            </div>
          </div>
          <div className="row end">
            <button className="ghost" onClick={() => setPick(null)}>
              닫기
            </button>
            <button className="primary" disabled={full || count(pick.id) >= MAX_COPIES} onClick={add}>
              {full ? '24장이 다 찼어요' : count(pick.id) >= MAX_COPIES ? '같은 캐릭터는 2장까지' : `⚡${cost}로 넣기`}
            </button>
          </div>
        </div>
      )}
      <div className="grid six pool">
        {shown.map((h) => {
          const n = count(h.id);
          return (
            <div key={h.id} className="pool-item">
              <SummonCardView
                card={heroToCard(h, suggestedCost(h))}
                hero={h}
                selected={pick?.id === h.id}
                dim={n >= MAX_COPIES}
                onClick={() => {
                  setPick(h);
                  setCost(suggestedCost(h));
                }}
              />
              {n > 0 && <span className="pool-count">×{n}</span>}
            </div>
          );
        })}
        {!shown.length && <p className="muted small">아직 사진으로 만든 캐릭터가 없어요.</p>}
      </div>
      <div className="row sticky">
        <button className="ghost" onClick={onCancel}>
          취소
        </button>
        <span className="small muted grow">{problems.length ? `덱은 정확히 ${DECK_SIZE}장이어야 해요` : '덱 완성!'}</span>
        <button className="primary" disabled={problems.length > 0} onClick={() => onSave({ id: deck?.id || newDeckId(), name: name.trim() || '덱', entries })}>
          저장
        </button>
      </div>
    </div>
  );
}
