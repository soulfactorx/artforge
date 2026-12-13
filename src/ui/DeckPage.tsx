import { useMemo, useState } from 'react';
import { useBack } from './back';
import { allowedElements, autoAce, autoComplete, decodeDeck, encodeDeck, validateDeck } from '../engine/deck';
import { newId } from '../engine/designer';
import { ELEMENT_LABEL } from '../engine/labels';
import { ELEMENTS, type Card, type Deck, type Element } from '../engine/types';
import { actions, useApp } from '../store/store';
import { CardView } from './CardView';
import { CardFilter } from './CardFilter';
import { EMPTY_FILTER, filterCards, type CardFilterState } from './cardFilter';
import { allCards, allLeaders, allPresets, cardMap, deckFace, sampleDecks } from './lookup';
import { isUnit } from '../engine/budget';

export function DeckPage() {
  const app = useApp();
  const [editing, setEditing] = useState<Deck | null>(null);
  const [importCode, setImportCode] = useState('');
  const [importErr, setImportErr] = useState('');
  useBack(!!editing, () => setEditing(null));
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
              {(() => { const f = deckFace(app, d); return <span className="deck-leader" title={f.title}>{f.thumb ? <img src={f.thumb} alt="" /> : f.emoji ?? '👤'}</span>; })()}
              <b>{d.name}</b>
              <span className="muted">
                {d.presetId === 'core' ? `⭐ ${deckFace(app, d).title}` : <>{leader?.name ?? '리더 없음'} · {leader ? ELEMENT_LABEL[leader.element] : ''}</>}
                {d.secondary ? ` + ${ELEMENT_LABEL[d.secondary]}` : ''} · {d.cardIds.length}장
              </span>
            </div>
          );
        })}
      </div>
      <h3>스타터·샘플 덱 <small>{sampleDecks().length}종 · 복사하면 내 덱으로 자유롭게 고칠 수 있어요</small></h3>
      <div className="deck-list">
        {sampleDecks().map((d) => {
          const leader = leaders.find((l) => l.id === d.leaderId);
          const presets = allPresets(app);
          const preset = presets.find((p) => p.id === d.presetId);
          return (
            <div key={d.id} className="deck-row sample">
              {(() => { const f = deckFace(app, d); return <span className="deck-leader" title={f.title}>{f.thumb ? <img src={f.thumb} alt="" /> : f.emoji ?? '👤'}</span>; })()}
              <div className="deck-row-body">
                <b>{d.name}</b> {preset && presets.length > 1 && <span className="tag">{preset.name}</span>}
                <div className="muted">
                  {d.presetId === 'core' ? `⭐ ${deckFace(app, d).title}` : <>{leader?.name} · {leader ? ELEMENT_LABEL[leader.element] : ''}</>}
                  {d.secondary ? ` + ${ELEMENT_LABEL[d.secondary]}` : ''} · {d.cardIds.length}장 — {d.description}
                </div>
              </div>
              <button
                onClick={() =>
                  setEditing({ id: newId('deck'), name: `${d.name} (내 덱)`, leaderId: d.leaderId, secondary: d.secondary, cardIds: [...d.cardIds], presetId: d.presetId, aceId: d.aceId, updatedAt: Date.now() })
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

  const core = !!rules.core;
  const legendIn = core && cards.some((c) => c.rarity === 'legendary');
  const blocked = (c: Card) => (counts.get(c.id) ?? 0) >= (c.rarity === 'legendary' ? 1 : rules.copies) || (legendIn && c.rarity === 'legendary' && !counts.get(c.id));
  const ace = core ? (deck.aceId && deck.cardIds.includes(deck.aceId) ? map.get(deck.aceId) : undefined) : undefined;
  const add = (c: Card) => {
    if (blocked(c) || deck.cardIds.length >= rules.deckSize) return;
    setDeck({ ...deck, cardIds: [...deck.cardIds, c.id] });
  };
  const remove = (id: string) => {
    const i = deck.cardIds.lastIndexOf(id);
    if (i < 0) return;
    const ids = [...deck.cardIds];
    ids.splice(i, 1);
    setDeck({ ...deck, cardIds: ids, aceId: ids.includes(deck.aceId ?? '') ? deck.aceId : undefined });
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
        {!core && <label>
          리더
          <select value={deck.leaderId} onChange={(e) => setDeck({ ...deck, leaderId: e.target.value })}>
            {leaders.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} ({ELEMENT_LABEL[l.element]})
              </option>
            ))}
          </select>
        </label>}
        {!core && <label>
          보조 속성
          <select value={deck.secondary ?? ''} onChange={(e) => setDeck({ ...deck, secondary: (e.target.value || null) as Element | null })}>
            <option value="">없음</option>
            {ELEMENTS.filter((x) => x !== leader.element && x !== 'neutral').map((x) => (
              <option key={x} value={x}>{ELEMENT_LABEL[x]}</option>
            ))}
          </select>
        </label>}
        {presets.length > 1 && <label>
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
        </label>}
        <button
          onClick={() => {
            const full = autoComplete(cards, pool, leader, core ? null : deck.secondary, rules, Date.now() % 100000);
            const ids = full.map((c) => c.id);
            setDeck({ ...deck, cardIds: ids, aceId: core && !(deck.aceId && ids.includes(deck.aceId)) ? autoAce(full) : deck.aceId });
          }}
        >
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
              <CardView key={c.id} card={c} size="sm" onClick={() => add(c)} dim={blocked(c)} badges={counts.get(c.id) ? [`×${counts.get(c.id)}`] : undefined} />
            ))}
          </div>
        </div>
        <div className="deck-side">
          <h3>
            덱 {deck.cardIds.length} / {rules.deckSize}
          </h3>
          {core && (
            <div className={`ace-pick ${ace ? 'set' : ''}`}>
              {ace ? (
                <>⭐ 에이스: <b>{ace.name}</b> <small className="muted">덱 위쪽 5장 안에 섞이고, 내 턴 시작에 보드에 있으면 각성(+2/+2)해요. 대전에서는 이 카드가 리더 얼굴이 돼요</small></>
              ) : (
                <>☆ 에이스를 정하세요. 아래 목록에서 유닛 옆 ☆를 누르면 돼요(안 정하면 가장 비싼 유닛)</>
              )}
            </div>
          )}
          <div className="curve">
            {report.curve.slice(0, core ? 9 : 11).map((n, i) => (
              <div key={i} className="curve-col">
                <div className="curve-bar" style={{ height: `${(n / maxCurve) * 60}px` }} />
                <small>{i === 10 ? '10+' : core && i === 8 ? '8' : i}</small>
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
                {c.rarity === 'legendary' && <span className="tag">레전드</span>}
                {core && isUnit(c.category) && (
                  <button
                    className={`ace-btn ${deck.aceId === c.id ? 'on' : ''}`}
                    title="에이스로 정하기"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeck({ ...deck, aceId: c.id });
                    }}
                  >
                    {deck.aceId === c.id ? '⭐' : '☆'}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
