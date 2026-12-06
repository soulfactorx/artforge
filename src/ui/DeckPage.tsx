import { useMemo, useState } from 'react';
import { allowedElements, autoComplete, decodeDeck, encodeDeck, validateDeck } from '../engine/deck';
import { newId } from '../engine/designer';
import { ELEMENT_LABEL } from '../engine/labels';
import { ELEMENTS, type Card, type Deck, type Element } from '../engine/types';
import { actions, useApp } from '../store/store';
import { CardView } from './CardView';
import { CardFilter } from './CardFilter';
import { EMPTY_FILTER, filterCards, type CardFilterState } from './cardFilter';
import { allCards, allLeaders, allPresets, cardMap } from './lookup';
import { SAMPLE_DECKS } from '../data/sampleDecks';

export function DeckPage() {
  const app = useApp();
  const [editing, setEditing] = useState<Deck | null>(null);
  const [importCode, setImportCode] = useState('');
  const [importErr, setImportErr] = useState('');
  const leaders = allLeaders(app);

  if (editing) return <DeckEditor initial={editing} onClose={() => setEditing(null)} />;

  return (
    <div className="page">
      <h2>덱</h2>
      <div className="row">
        <button
          className="primary"
          onClick={() =>
            setEditing({ id: newId('deck'), name: '새 덱', leaderId: leaders[0].id, secondary: null, cardIds: [], updatedAt: Date.now() })
          }
        >
          + 새 덱
        </button>
        <input placeholder="덱 코드 붙여넣기" value={importCode} onChange={(e) => setImportCode(e.target.value)} />
        <button
          onClick={() => {
            const d = decodeDeck(importCode);
            if (!d) return setImportErr('덱 코드를 읽지 못했습니다');
            const known = cardMap(app);
            const missing = d.cardIds.filter((id) => !known.has(id)).length;
            setImportErr(missing ? `내 컬렉션에 없는 카드 ${missing}장은 빠졌습니다(생성 카드는 만든 사람의 기기에만 있습니다)` : '');
            setEditing({ id: newId('deck'), name: '가져온 덱', leaderId: d.leaderId, secondary: d.secondary, cardIds: d.cardIds.filter((id) => known.has(id)), updatedAt: Date.now() });
            setImportCode('');
          }}
        >
          가져오기
        </button>
      </div>
      {importErr && <p className="notice">{importErr}</p>}
      <h3>내 덱</h3>
      {app.decks.length === 0 && <p className="muted">덱이 없습니다. 아래 샘플 덱을 복사하거나, 새 덱을 만들고 '자동 완성'을 누르면 바로 대전할 수 있어요.</p>}
      <div className="deck-list">
        {app.decks.map((d) => {
          const leader = leaders.find((l) => l.id === d.leaderId);
          return (
            <div key={d.id} className="deck-row" onClick={() => setEditing(d)}>
              <span className="deck-leader">{leader?.emoji ?? '👤'}</span>
              <b>{d.name}</b>
              <span className="muted">
                {leader?.name ?? '리더 없음'} · {leader ? ELEMENT_LABEL[leader.element] : ''}
                {d.secondary ? ` + ${ELEMENT_LABEL[d.secondary]}` : ''} · {d.cardIds.length}장
              </span>
            </div>
          );
        })}
      </div>
      <h3>샘플 덱 <small>{SAMPLE_DECKS.length}종 · 복사하면 내 덱으로 자유롭게 고칠 수 있어요</small></h3>
      <div className="deck-list">
        {SAMPLE_DECKS.map((d) => {
          const leader = leaders.find((l) => l.id === d.leaderId);
          const preset = allPresets(app).find((p) => p.id === d.presetId);
          return (
            <div key={d.id} className="deck-row sample">
              <span className="deck-leader">{leader?.emoji ?? '👤'}</span>
              <div className="deck-row-body">
                <b>{d.name}</b> <span className="tag">{preset?.name ?? '스탠다드'}</span>
                <div className="muted">
                  {leader?.name} · {leader ? ELEMENT_LABEL[leader.element] : ''}
                  {d.secondary ? ` + ${ELEMENT_LABEL[d.secondary]}` : ''} · {d.cardIds.length}장 — {d.description}
                </div>
              </div>
              <button
                onClick={() =>
                  setEditing({ id: newId('deck'), name: `${d.name} (내 덱)`, leaderId: d.leaderId, secondary: d.secondary, cardIds: [...d.cardIds], presetId: d.presetId, updatedAt: Date.now() })
                }
              >
                복사해서 편집
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DeckEditor({ initial, onClose }: { initial: Deck; onClose: () => void }) {
  const app = useApp();
  const [deck, setDeck] = useState<Deck>(initial);
  const presets = allPresets(app);
  const [presetId, setPresetId] = useState(presets.some((p) => p.id === initial.presetId) ? initial.presetId! : presets[0].id);
  const [codeShown, setCodeShown] = useState(false);
  const rules = presets.find((p) => p.id === presetId)!.rules;
  const leaders = allLeaders(app);
  const leader = leaders.find((l) => l.id === deck.leaderId) ?? leaders[0];
  const map = cardMap(app);
  const cards = deck.cardIds.map((id) => map.get(id)).filter((c): c is Card => !!c);
  const report = validateDeck(cards, leader, deck.secondary, rules);
  const allowed = rules.enforceElements ? allowedElements(leader, deck.secondary) : ELEMENTS;
  const banned = rules.bannedCategories ?? [];
  const pool = useMemo(
    () => allCards(app).filter((c) => allowed.includes(c.element) && !banned.includes(c.category)).sort((a, b) => a.cost - b.cost),
    [app, allowed, banned],
  );
  const [filter, setFilter] = useState<CardFilterState>(EMPTY_FILTER);
  const shownPool = useMemo(() => filterCards(pool, filter), [pool, filter]);
  const counts = new Map<string, number>();
  for (const id of deck.cardIds) counts.set(id, (counts.get(id) ?? 0) + 1);

  const add = (c: Card) => {
    const limit = c.rarity === 'legendary' ? 1 : rules.copies;
    if ((counts.get(c.id) ?? 0) >= limit || deck.cardIds.length >= rules.deckSize) return;
    setDeck({ ...deck, cardIds: [...deck.cardIds, c.id] });
  };
  const remove = (id: string) => {
    const i = deck.cardIds.lastIndexOf(id);
    if (i < 0) return;
    const ids = [...deck.cardIds];
    ids.splice(i, 1);
    setDeck({ ...deck, cardIds: ids });
  };
  const save = () => {
    actions.saveDeck({ ...deck, updatedAt: Date.now() });
    onClose();
  };
  const maxCurve = Math.max(1, ...report.curve);
  const uniqueInDeck = [...new Set(deck.cardIds)].map((id) => map.get(id)).filter((c): c is Card => !!c).sort((a, b) => a.cost - b.cost);

  return (
    <div className="page">
      <div className="row">
        <button onClick={onClose}>← 목록</button>
        <input value={deck.name} onChange={(e) => setDeck({ ...deck, name: e.target.value.slice(0, 30) })} />
        <button className="primary" onClick={save}>저장</button>
        <button
          className="danger"
          onClick={() => {
            actions.deleteDeck(deck.id);
            onClose();
          }}
        >
          삭제
        </button>
      </div>
      <div className="row">
        <label>
          리더
          <select value={deck.leaderId} onChange={(e) => setDeck({ ...deck, leaderId: e.target.value })}>
            {leaders.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} ({ELEMENT_LABEL[l.element]})
              </option>
            ))}
          </select>
        </label>
        <label>
          보조 속성
          <select value={deck.secondary ?? ''} onChange={(e) => setDeck({ ...deck, secondary: (e.target.value || null) as Element | null })}>
            <option value="">없음</option>
            {ELEMENTS.filter((x) => x !== leader.element && x !== 'neutral').map((x) => (
              <option key={x} value={x}>{ELEMENT_LABEL[x]}</option>
            ))}
          </select>
        </label>
        <label>
          검사 규칙
          <select
            value={presetId}
            onChange={(e) => {
              setPresetId(e.target.value);
              setDeck({ ...deck, presetId: e.target.value });
            }}
          >
            {presets.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        <button onClick={() => setDeck({ ...deck, cardIds: autoComplete(cards, pool, leader, deck.secondary, rules, Date.now() % 100000).map((c) => c.id) })}>
          자동 완성
        </button>
        <button onClick={() => setDeck({ ...deck, cardIds: [] })}>비우기</button>
        <button onClick={() => setCodeShown(!codeShown)}>덱 코드</button>
      </div>
      {codeShown && <textarea className="code" readOnly value={encodeDeck(deck.leaderId, deck.secondary, deck.cardIds)} onFocus={(e) => e.target.select()} />}

      <div className="deck-editor">
        <div className="deck-pool">
          <h3>카드 풀 <small>({allowed.map((e) => ELEMENT_LABEL[e]).join(', ')}) · 눌러서 넣기</small></h3>
          <CardFilter value={filter} onChange={setFilter} elements={allowed} showSource total={pool.length} shown={shownPool.length} />
          <div className="grid small">
            {shownPool.length === 0 && <p className="muted">조건에 맞는 카드가 없습니다.</p>}
            {shownPool.map((c) => (
              <CardView key={c.id} card={c} size="sm" onClick={() => add(c)} dim={(counts.get(c.id) ?? 0) >= (c.rarity === 'legendary' ? 1 : rules.copies)} badges={counts.get(c.id) ? [`×${counts.get(c.id)}`] : undefined} />
            ))}
          </div>
        </div>
        <div className="deck-side">
          <h3>
            덱 {deck.cardIds.length} / {rules.deckSize}
          </h3>
          <div className="curve">
            {report.curve.map((n, i) => (
              <div key={i} className="curve-col">
                <div className="curve-bar" style={{ height: `${(n / maxCurve) * 60}px` }} />
                <small>{i === 10 ? '10+' : i}</small>
              </div>
            ))}
          </div>
          {report.errors.map((e) => (
            <div key={e} className="error">{e}</div>
          ))}
          {report.warnings.map((e) => (
            <div key={e} className="notice">{e}</div>
          ))}
          {report.tagCounts.length > 0 && (
            <div className="tags">
              태그: {report.tagCounts.slice(0, 8).map(([t, n]) => <span key={t} className="tag">[{t}] {n}</span>)}
            </div>
          )}
          <ul className="deck-cards">
            {uniqueInDeck.map((c) => (
              <li key={c.id} onClick={() => remove(c.id)} title="눌러서 한 장 빼기">
                <span className="cost-dot">{c.cost}</span> {c.name} <span className="muted">×{counts.get(c.id)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
