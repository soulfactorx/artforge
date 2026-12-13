import { useEffect, useMemo, useRef, useState } from 'react';
import { useBack } from './back';
import { addCardsToDeck, addTag, cleanTag, recategorize, removeTag } from '../engine/bulk';
import { CATEGORY_LABEL } from '../engine/labels';
import { clearPrivate, markPrivate, PRIVACY_REASON_LABEL, PRIVACY_REASONS, type PrivacyReason } from '../engine/privacy';
import { PrivacyBox } from './PrivacyBox';
import type { Category, Deck } from '../engine/types';
import { buildSet } from '../store/setPack';
import { getSettings } from '../store/settings';
import { fmtBytes } from '../store/storage';
import type { DeletedCards } from '../store/store';
import { allLeaders, allPresets, cardMap, sampleCards } from './lookup';
import { effectText } from '../engine/labels';
import { newId } from '../engine/designer';
import type { Card } from '../engine/types';
import { LEADER_SKILL_OPTIONS } from '../data/samples';
import { actions, useApp } from '../store/store';
import { CardView } from './CardView';
import { CardEditor } from './CardEditor';
import { CardFxBox } from './CardFxBox';
import { CardFilter } from './CardFilter';
import { EMPTY_FILTER, filterCards, type CardFilterState } from './cardFilter';

export function CollectionPage() {
  const app = useApp();
  const [filter, setFilter] = useState<CardFilterState>(() => ({ ...EMPTY_FILTER, source: app.cards.length > 0 ? 'mine' : 'all', sort: app.cards.length > 0 ? 'new' : 'cost' }));
  const [openId, setOpenId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const lastPick = useRef<string | null>(null);

  const base = useMemo(() => [...app.cards, ...sampleCards()], [app.cards]);
  const list = useMemo(() => filterCards(base, filter), [base, filter]);
  // 고친 뒤에도 최신 카드를 보여 주도록 id로 찾습니다
  const open = openId ? base.find((c) => c.id === openId) ?? null : null;

  // 지워졌거나 필터에서 사라진 카드도 선택은 유지하되, 없는 카드는 빼 둡니다
  useEffect(() => {
    setSelected((prev) => {
      const ids = new Set(base.map((c) => c.id));
      const next = new Set([...prev].filter((x) => ids.has(x)));
      return next.size === prev.size ? prev : next;
    });
  }, [base]);

  const toggle = (id: string, shift: boolean) => {
    const prev = lastPick.current;
    setSelected((cur) => {
      const next = new Set(cur);
      if (shift && prev) {
        const a = list.findIndex((c) => c.id === prev);
        const b = list.findIndex((c) => c.id === id);
        if (a >= 0 && b >= 0) {
          for (let i = Math.min(a, b); i <= Math.max(a, b); i++) next.add(list[i].id);
          return next;
        }
      }
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    lastPick.current = id;
  };
  const stopPicking = () => {
    setPicking(false);
    setSelected(new Set());
    lastPick.current = null;
  };  useBack(picking, stopPicking);


  return (
    <div className={`page ${picking ? 'picking' : ''}`}>
      <h2>컬렉션 <small>내 카드 {app.cards.length}장 · 샘플 {sampleCards().length}장</small></h2>
      <CardFilter value={filter} onChange={setFilter} showSource total={base.length} shown={list.length} />
      <div className="row wrap coll-pickbar">
        <button className={picking ? 'on' : ''} onClick={() => (picking ? stopPicking() : setPicking(true))}>
          {picking ? '선택 끝내기' : '☑️ 여러 장 선택'}
        </button>
        {picking && (
          <>
            <button onClick={() => setSelected(new Set([...selected, ...list.map((c) => c.id)]))}>보이는 카드 모두 선택</button>
            <button onClick={() => setSelected(new Set(list.filter((c) => !selected.has(c.id)).map((c) => c.id)))}>선택 반전</button>
            <button onClick={() => setSelected(new Set())} disabled={!selected.size}>선택 해제</button>
            <span className="muted small">카드를 눌러 고르세요. Shift를 누른 채 누르면 범위로 골라집니다.</span>
          </>
        )}
        {!picking && <span className="muted small">모바일은 카드를 길게 누르면 선택이 시작돼요.</span>}
      </div>
      {app.cards.length === 0 && filter.source === 'mine' && (
        <p className="muted">아직 만든 카드가 없습니다. '카드 만들기'에서 사진을 올려 보세요. 샘플 카드만으로도 바로 대전할 수 있습니다.</p>
      )}
      {list.length === 0 && base.length > 0 && <p className="muted">조건에 맞는 카드가 없습니다.</p>}
      <div className="grid">
        {list.map((c) => (
          <PickCard
            key={c.id}
            card={c}
            picking={picking}
            checked={selected.has(c.id)}
            onOpen={() => setOpenId(c.id)}
            onToggle={(shift) => toggle(c.id, shift)}
            onLongPress={() => {
              setPicking(true);
              toggle(c.id, false);
            }}
          />
        ))}
      </div>
      {picking && <BulkBar ids={[...selected]} onDone={() => setSelected(new Set())} />}
      {open && <CardModal card={open} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function PickCard({ card, picking, checked, onOpen, onToggle, onLongPress }: { card: Card; picking: boolean; checked: boolean; onOpen: () => void; onToggle: (shift: boolean) => void; onLongPress: () => void }) {
  const touch = useRef<{ x: number; y: number; t: ReturnType<typeof setTimeout> | null; long: boolean } | null>(null);
  const end = () => {
    if (touch.current?.t) clearTimeout(touch.current.t);
  };
  return (
    <div
      className={`pick-card ${picking ? 'picking' : ''} ${checked ? 'checked' : ''}`}
      onClickCapture={(e) => {
        if (touch.current?.long) {
          touch.current = null;
          e.stopPropagation();
          e.preventDefault();
          return;
        }
        if (picking) {
          e.stopPropagation();
          onToggle(e.shiftKey);
        }
      }}
      onTouchStart={(e) => {
        if (picking) return;
        const p = e.touches[0];
        const t = setTimeout(() => {
          if (touch.current) touch.current.long = true;
          onLongPress();
        }, 550);
        touch.current = { x: p.clientX, y: p.clientY, t, long: false };
      }}
      onTouchMove={(e) => {
        const st = touch.current;
        if (!st) return;
        const p = e.touches[0];
        if (Math.abs(p.clientX - st.x) > 10 || Math.abs(p.clientY - st.y) > 10) end();
      }}
      onTouchEnd={end}
      onContextMenu={(e) => touch.current?.long && e.preventDefault()}
    >
      <CardView card={card} onClick={onOpen} selected={checked} />
      {picking && <span className="pick-mark" aria-hidden>{checked ? '✓' : ''}</span>}
    </div>
  );
}

const CAT_ORDER: Category[] = ['character', 'beast', 'equipment', 'spell'];

/** 고른 카드에 한꺼번에: 삭제(되돌리기), 카테고리, 태그, 덱에 넣기, 내보내기 */
function BulkBar({ ids, onDone }: { ids: string[]; onDone: () => void }) {
  const app = useApp();
  const [msg, setMsg] = useState('');
  const [undo, setUndo] = useState<{ snap: DeletedCards; ids: string[] } | null>(null);
  const [tag, setTag] = useState('');
  const [deckId, setDeckId] = useState('');
  const undoRef = useRef(undo);
  undoRef.current = undo;

  // 되돌리기 시간이 끝나면(또는 화면을 떠나면) 원본 사진까지 정리
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => {
      actions.purgeSources(undo.ids);
      setUndo(null);
    }, 8000);
    return () => clearTimeout(t);
  }, [undo]);
  useEffect(() => () => {
    if (undoRef.current) actions.purgeSources(undoRef.current.ids);
  }, []);

  const map = cardMap(app);
  const picked = ids.map((id) => map.get(id)).filter((c): c is Card => !!c);
  const mineIds = new Set(app.cards.map((c) => c.id));
  const mine = picked.filter((c) => mineIds.has(c.id));
  const samples = picked.length - mine.length;
  const sampleNote = samples ? ` 샘플 카드 ${samples}장은 건너뛰었어요.` : '';
  const tagsInPick = [...new Set(mine.flatMap((c) => c.tags))].slice(0, 12);

  const remove = () => {
    if (!mine.length) return setMsg('지울 수 있는 내 카드가 없어요. 샘플 카드는 지울 수 없어요.');
    if (undo) actions.purgeSources(undo.ids);
    const snap = actions.deleteCards(mine.map((c) => c.id));
    setUndo({ snap, ids: mine.map((c) => c.id) });
    const decks = snap.decks.length ? ` 덱 ${snap.decks.length}개에서도 빠졌어요.` : '';
    setMsg(`${mine.length}장을 지웠어요.${decks}${sampleNote}`);
    onDone();
  };
  const recat = (cat: Category) => {
    const out: Card[] = [];
    let skipped = 0;
    for (const c of mine) {
      const r = recategorize(c, cat);
      if (r) out.push(r);
      else skipped++;
    }
    actions.saveCards(out);
    setMsg(`${out.length}장을 ${CATEGORY_LABEL[cat]}(으)로 바꾸고 능력치를 다시 계산했어요.${skipped ? ` 예전 버전에서 만든 카드 ${skipped}장은 계산 정보가 없어 그대로 두었어요.` : ''}${sampleNote}`);
  };
  const tagAll = (add: boolean, t: string) => {
    const clean = cleanTag(t);
    if (!clean) return;
    const out = mine.map((c) => (add ? addTag(c, clean) : removeTag(c, clean)));
    const changed = out.filter((c, i) => c !== mine[i]);
    actions.saveCards(changed);
    setMsg(`${changed.length}장에서 태그 '${clean}'을 ${add ? '붙였어요' : '뗐어요'}.${sampleNote}`);
    if (add) setTag('');
  };
  const setPrivacy = (v: string) => {
    if (!mine.length) return setMsg('샘플 카드는 개인용 표시를 바꿀 수 없어요.');
    if (v === 'clear') {
      actions.saveCards(mine.map((c) => (c.privateOnly ? clearPrivate(c) : c)));
      setMsg(`${mine.filter((c) => c.privateOnly).length}장의 개인용 표시를 뗐어요. AI 판단 기록은 카드 보기에서 계속 확인할 수 있어요.${sampleNote}`);
    } else {
      const r = v as PrivacyReason;
      actions.saveCards(mine.map((c) => markPrivate(c, [...new Set([...(c.privateOnly ? c.privacy?.reasons ?? [] : []), r])], c.privateOnly ? c.privacy?.note : '')));
      setMsg(`${mine.length}장을 개인용으로 표시했어요(사유: ${PRIVACY_REASON_LABEL[r]}). 사유를 직접 적으려면 카드를 열어 '사유 고치기'를 누르세요.${sampleNote}`);
    }
  };
  const toDeck = () => {
    if (!picked.length) return;
    const presets = allPresets(app);
    let deck: Deck | undefined = app.decks.find((d) => d.id === deckId);
    let created = false;
    if (!deck) {
      const count = new Map<string, number>();
      for (const c of picked) count.set(c.element, (count.get(c.element) ?? 0) + 1);
      const top = [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      const leaders = allLeaders(app);
      const leader = leaders.find((l) => l.element === top) ?? leaders[0];
      deck = { id: newId('deck'), name: `새 덱 ${new Date().toLocaleDateString('ko-KR')}`, leaderId: leader.id, secondary: null, cardIds: [], updatedAt: Date.now() };
      created = true;
    }
    const rules = presets.find((p) => p.id === deck!.presetId)?.rules ?? presets[0].rules;
    const r = addCardsToDeck(deck, picked, rules);
    if (r.added || created) actions.saveDeck(r.deck);
    if (created) setDeckId(r.deck.id);
    const why = [r.limited && `같은 카드 제한 ${r.limited}장`, r.full && `덱이 가득 차서 ${r.full}장`, r.banned && `규칙상 못 쓰는 카테고리 ${r.banned}장`].filter(Boolean).join(', ');
    setMsg(`'${r.deck.name}'${created ? '(새로 만듦)' : ''}에 ${r.added}장을 넣었어요. 지금 ${r.deck.cardIds.length}/${rules.deckSize}장이에요.${why ? ` 넣지 못한 카드: ${why}.` : ''} 덱 화면에서 속성과 리더를 확인하세요.`);
  };
  const exportPick = () => {
    if (!mine.length) return setMsg('내보낼 내 카드가 없어요. 샘플 카드는 앱에 이미 들어 있어요.');
    const pack = buildSet(
      { cards: mine, decks: [], presets: [], leaders: [], players: [], cardFx: Object.fromEntries(Object.entries(app.cardFx).filter(([k]) => mineIds.has(k) && ids.includes(k))), backgrounds: [] },
      getSettings(),
      { origin: false, backgrounds: false, settings: false },
      __APP_VERSION__,
    );
    const blob = new Blob([JSON.stringify(pack)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const d = new Date();
    a.download = `artforge-cards-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${mine.length}.artforge-set.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    setMsg(`${mine.length}장을 파일로 내보냈어요(${fmtBytes(blob.size)}). 설정의 '전체 게임 세트 가져오기'로 다른 기기에 합칠 수 있어요.${sampleNote}`);
  };

  const none = !ids.length;
  return (
    <div className="bulk-bar">
      <div className="row wrap">
        <strong>{ids.length}장 선택</strong>
        <button className="danger" disabled={none} onClick={remove}>🗑 삭제</button>
        <select value="" disabled={none} onChange={(e) => e.target.value && recat(e.target.value as Category)} aria-label="카테고리 바꾸기">
          <option value="">카테고리 바꾸기…</option>
          {CAT_ORDER.map((c) => (
            <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>
          ))}
        </select>
        <span className="bulk-tag">
          <input value={tag} maxLength={20} placeholder="태그" onChange={(e) => setTag(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && tagAll(true, tag)} />
          <button disabled={none || !tag.trim()} onClick={() => tagAll(true, tag)}>태그 붙이기</button>
        </span>
        {tagsInPick.length > 0 && (
          <select value="" onChange={(e) => e.target.value && tagAll(false, e.target.value)} aria-label="태그 떼기">
            <option value="">태그 떼기…</option>
            {tagsInPick.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        )}
        <select value="" disabled={none} onChange={(e) => e.target.value && setPrivacy(e.target.value)} aria-label="개인용 표시">
          <option value="">개인용 표시…</option>
          {PRIVACY_REASONS.filter((r) => r !== 'other').map((r) => (
            <option key={r} value={r}>🔒 {PRIVACY_REASON_LABEL[r]}</option>
          ))}
          <option value="other">🔒 기타</option>
          <option value="clear">표시 해제</option>
        </select>
        <span className="bulk-deck">
          <select value={deckId} onChange={(e) => setDeckId(e.target.value)} aria-label="넣을 덱">
            <option value="">새 덱 만들기</option>
            {app.decks.map((d) => (
              <option key={d.id} value={d.id}>{d.name} ({d.cardIds.length}장)</option>
            ))}
          </select>
          <button disabled={none} onClick={toDeck}>덱에 넣기</button>
        </span>
        <button disabled={none} onClick={exportPick}>⬇ 내보내기</button>
      </div>
      {msg && (
        <p className="small bulk-msg">
          {msg}
          {undo && (
            <button
              className="link"
              onClick={() => {
                actions.restoreCards(undo.snap);
                setUndo(null);
                setMsg(`${undo.ids.length}장을 되살렸어요.`);
              }}
            >
              실행 취소
            </button>
          )}
        </p>
      )}
    </div>
  );
}

function CardModal({ card, onClose }: { card: Card; onClose: () => void }) {
  const mine = card.source === 'image';
  const [leaderSkill, setLeaderSkill] = useState(0);
  const options = LEADER_SKILL_OPTIONS[card.element];
  const [made, setMade] = useState(false);
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <div className="modal-bg" onClick={() => setEditing(false)}>
        <div className="modal" onClick={(e) => e.stopPropagation()}>
          <CardEditor card={card} onDone={() => setEditing(false)} />
        </div>
      </div>
    );
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-body">
          <CardView card={card} size="lg" />
          <div className="modal-side">
            {mine ? (
              <PrivacyBox value={card} onChange={(v) => actions.saveCard({ ...card, privateOnly: v.privateOnly, privacy: v.privacy })} />
            ) : null}
            {card.origin && (
              <details open>
                <summary>생성 근거 ({card.origin.mode === 'vision' ? `AI: ${card.origin.modelName}` : '공식 모드'})</summary>
                <ul className="notes">
                  {card.origin.notes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              </details>
            )}
            {mine && card.category === 'character' && (
              <div className="box">
                <b>이 카드로 리더 만들기</b>
                <p className="muted">리더 스킬은 속성별 후보 3개 중에서 고릅니다(2 에테르, 턴당 1회).</p>
                {options.map((o, i) => (
                  <label key={o.name} className="check">
                    <input type="radio" checked={leaderSkill === i} onChange={() => setLeaderSkill(i)} /> {o.name}: {effectText(o.skill, { bare: true })}
                  </label>
                ))}
                <button
                  disabled={made}
                  onClick={() => {
                    actions.saveLeader({
                      id: newId('leader'),
                      name: card.name,
                      element: card.element,
                      image: card.image,
                      emoji: card.emoji,
                      skillName: options[leaderSkill].name,
                      skill: options[leaderSkill].skill,
                    });
                    setMade(true);
                  }}
                >
                  {made ? '리더로 등록됨 ✓' : '리더로 등록'}
                </button>
              </div>
            )}
            <CardFxBox card={card} />
            <div className="row">
              {mine && (
                <button className="primary" onClick={() => setEditing(true)}>
                  ✏️ 카드 고치기
                </button>
              )}
              {mine && (
                <button
                  className="danger"
                  onClick={() => {
                    actions.deleteCard(card.id);
                    onClose();
                  }}
                >
                  카드 삭제
                </button>
              )}
              <button onClick={onClose}>닫기</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
