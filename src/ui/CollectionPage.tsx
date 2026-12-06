import { useMemo, useState } from 'react';
import { effectText } from '../engine/labels';
import { newId } from '../engine/designer';
import type { Card } from '../engine/types';
import { LEADER_SKILL_OPTIONS, SAMPLE_CARDS } from '../data/samples';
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

  const base = useMemo(() => [...app.cards, ...SAMPLE_CARDS], [app.cards]);
  const list = useMemo(() => filterCards(base, filter), [base, filter]);
  // 고친 뒤에도 최신 카드를 보여 주도록 id로 찾습니다
  const open = openId ? base.find((c) => c.id === openId) ?? null : null;

  return (
    <div className="page">
      <h2>컬렉션 <small>내 카드 {app.cards.length}장 · 샘플 {SAMPLE_CARDS.length}장</small></h2>
      <CardFilter value={filter} onChange={setFilter} showSource total={base.length} shown={list.length} />
      {app.cards.length === 0 && filter.source === 'mine' && (
        <p className="muted">아직 만든 카드가 없습니다. '카드 만들기'에서 사진을 올려 보세요. 샘플 카드만으로도 바로 대전할 수 있습니다.</p>
      )}
      {list.length === 0 && base.length > 0 && <p className="muted">조건에 맞는 카드가 없습니다.</p>}
      <div className="grid">
        {list.map((c) => (
          <CardView key={c.id} card={c} onClick={() => setOpenId(c.id)} />
        ))}
      </div>
      {open && <CardModal card={open} onClose={() => setOpenId(null)} />}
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
