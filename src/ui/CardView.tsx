import { useState } from 'react';
import { isUnit } from '../engine/budget';
import { cardTerms, type Term } from '../engine/terms';
import { cardEffectLines, CATEGORY_LABEL, ELEMENT_COLOR, ELEMENT_LABEL, KEYWORD_ICON, KEYWORD_LABEL, KEYWORD_RULE, RARITY_LABEL } from '../engine/labels';
import type { Card } from '../engine/types';

interface Props {
  card: Card;
  size?: 'sm' | 'md' | 'lg';
  /** 전장 유닛처럼 현재 스탯을 덮어쓸 때 */
  attack?: number;
  health?: number;
  maxHealth?: number;
  dim?: boolean;
  selected?: boolean;
  highlight?: boolean;
  onClick?: () => void;
  badges?: string[];
  /** 대전 방식에 따른 수치 표시 배율(제물 소환형 500) */
  scale?: number;
  /** 코스트 자리 표시를 바꿀 때(제물 소환형: 레벨·제물) */
  costLabel?: string;
  /** 상세보기(lg)에서 카드 용어와 함께 보여 줄 규칙 용어(주사위 모듈, 역전) */
  extraTerms?: Term[];
  /** 지금 낼 수 있음(판 안 도움) */
  glow?: boolean;
  /** 추천 수(판 안 도움) */
  hinted?: boolean;
}

export function CardView(props: Props) {
  if (props.size !== 'lg') return <CardFace {...props} />;
  return <CardDetail {...props} />;
}

/** 상세보기: 카드 아래 용어 칩을 누르면 설명이 펼쳐집니다 */
function CardDetail(props: Props) {
  const terms = [...cardTerms(props.card), ...(props.extraTerms ?? [])];
  const [open, setOpen] = useState<string | null>(null);
  const cur = terms.find((t) => t.id === open);
  return (
    <div className="card-detail">
      <CardFace {...props} />
      {terms.length > 0 && (
        <div className="card-terms" onClick={(e) => e.stopPropagation()}>
          <div className="card-terms-chips">
            {terms.map((t) => (
              <button
                key={t.id}
                className={`term-chip ${t.kind} ${open === t.id ? 'on' : ''}`}
                aria-expanded={open === t.id}
                onClick={() => setOpen(open === t.id ? null : t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          {cur ? (
            <div className="term-desc" role="note">
              <b>{cur.label}</b> {cur.text}
            </div>
          ) : (
            <div className="term-hint">용어를 누르면 설명이 나와요</div>
          )}
        </div>
      )}
    </div>
  );
}

function CardFace({ card, size = 'md', attack, health, maxHealth, dim, selected, highlight, onClick, badges, scale = 1, costLabel, glow, hinted }: Props) {
  const color = ELEMENT_COLOR[card.element];
  const unit = isUnit(card.category);
  const a = (attack ?? card.attack) * scale;
  const h = (health ?? card.health) * scale;
  const lines = cardEffectLines(card.effects, card.category === 'spell', scale);
  return (
    <div
      className={`card card-${size} rarity-${card.rarity} ${dim ? 'dim' : ''} ${selected ? 'selected' : ''} ${highlight ? 'highlight' : ''} ${glow ? 'playable' : ''} ${hinted ? 'hinted' : ''} ${onClick ? 'clickable' : ''}`}
      style={{ ['--el' as string]: color }}
      onClick={onClick}
      title={`${card.name} · ${CATEGORY_LABEL[card.category]} · ${ELEMENT_LABEL[card.element]} · ${RARITY_LABEL[card.rarity]}\n${card.keywords.map((k) => `${KEYWORD_LABEL[k]}: ${KEYWORD_RULE[k]}`).join('\n')}\n${lines.join('\n')}\n${card.flavor}`}
    >
      <div className="card-bg">
        {card.image ? <img src={card.image.thumb} alt="" draggable={false} /> : <span className="card-emoji">{card.emoji ?? '✨'}</span>}
      </div>
      {!card.land && <div className="card-cost">{costLabel ?? card.cost}</div>}
      {card.privateOnly && <span className="card-private">개인용</span>}
      <div className={`card-info ${unit || card.category === 'equipment' ? 'has-stats' : ''}`}>
        <div className="card-name">{card.name}</div>
        <div className="card-type">
          {CATEGORY_LABEL[card.category]} · {ELEMENT_LABEL[card.element]}
        </div>
        {size !== 'sm' && (
          <div className="card-text">
            {card.keywords.length > 0 && <div className="card-kw">{card.keywords.map((k) => (
                  <span key={k} className="kw" title={KEYWORD_RULE[k]}>{KEYWORD_ICON[k]} {KEYWORD_LABEL[k]}</span>
                ))}</div>}
            {lines.map((l, i) => (
              <div key={i}>{l}</div>
            ))}
            {size === 'lg' && card.flavor && <div className="card-flavor">{card.flavor}</div>}
            {size === 'lg' && card.tags.length > 0 && <div className="card-tags">{card.tags.map((t) => `[${t}]`).join(' ')}</div>}
          </div>
        )}
        {size === 'sm' && card.keywords.length > 0 && <div className="card-kw-sm">{card.keywords.map((k) => `${KEYWORD_ICON[k]}${KEYWORD_LABEL[k]}`).join(' ')}</div>}
      </div>
      {(unit || card.category === 'equipment') && (
        <div className="card-stats">
          <span className="stat-atk">{card.category === 'equipment' ? `+${a}` : a}</span>
          <span className={`stat-hp ${maxHealth !== undefined && h < maxHealth * scale ? 'hurt' : ''}`}>{card.category === 'equipment' ? `+${h}` : h}</span>
        </div>
      )}
      {badges && badges.length > 0 && (
        <div className="card-badges">
          {badges.map((b) => (
            <span key={b}>{b}</span>
          ))}
        </div>
      )}
    </div>
  );
}
