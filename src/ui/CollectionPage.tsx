import { useMemo, useState } from 'react';
import { CATEGORY_LABEL, effectText, ELEMENT_LABEL } from '../engine/labels';
import { newId } from '../engine/designer';
import { CATEGORIES, ELEMENTS, type Card, type Category, type Element } from '../engine/types';
import { LEADER_SKILL_OPTIONS, SAMPLE_CARDS } from '../data/samples';
import { actions, useApp } from '../store/store';
import { CardView } from './CardView';

export function CollectionPage() {
  const app = useApp();
  const [showSamples, setShowSamples] = useState(false);
  const [el, setEl] = useState<Element | ''>('');
  const [cat, setCat] = useState<Category | ''>('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Card | null>(null);

  const list = useMemo(() => {
    const base = showSamples ? [...app.cards, ...SAMPLE_CARDS] : app.cards;
    return base
      .filter((c) => !el || c.element === el)
      .filter((c) => !cat || c.category === cat)
      .filter((c) => !q || c.name.includes(q) || c.tags.some((t) => t.includes(q)));
  }, [app.cards, showSamples, el, cat, q]);

  return (
    <div className="page">
      <h2>컬렉션 <small>내 카드 {app.cards.length}장 · 샘플 {SAMPLE_CARDS.length}장</small></h2>
      <div className="filters">
        <input placeholder="이름·태그 검색" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={el} onChange={(e) => setEl(e.target.value as Element | '')}>
          <option value="">모든 속성</option>
          {ELEMENTS.map((x) => (
            <option key={x} value={x}>{ELEMENT_LABEL[x]}</option>
          ))}
        </select>
        <select value={cat} onChange={(e) => setCat(e.target.value as Category | '')}>
          <option value="">모든 카테고리</option>
          {CATEGORIES.map((x) => (
            <option key={x} value={x}>{CATEGORY_LABEL[x]}</option>
          ))}
        </select>
        <label className="check">
          <input type="checkbox" checked={showSamples} onChange={(e) => setShowSamples(e.target.checked)} /> 샘플 카드도 보기
        </label>
      </div>
      {list.length === 0 && <p className="muted">아직 카드가 없습니다. '카드 만들기'에서 사진을 올려 보세요. 샘플 카드만으로도 바로 대전할 수 있습니다.</p>}
      <div className="grid">
        {list.map((c) => (
          <CardView key={c.id} card={c} onClick={() => setOpen(c)} />
        ))}
      </div>
      {open && <CardModal card={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function CardModal({ card, onClose }: { card: Card; onClose: () => void }) {
  const mine = card.source === 'image';
  const [leaderSkill, setLeaderSkill] = useState(0);
  const options = LEADER_SKILL_OPTIONS[card.element];
  const [made, setMade] = useState(false);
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
            <div className="row">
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
