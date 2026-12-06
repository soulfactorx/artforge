import { isUnit } from '../engine/budget';
import { cardEffectLines, CATEGORY_LABEL, ELEMENT_COLOR, ELEMENT_LABEL, KEYWORD_LABEL, KEYWORD_RULE, RARITY_LABEL } from '../engine/labels';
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
}

export function CardView({ card, size = 'md', attack, health, maxHealth, dim, selected, highlight, onClick, badges, scale = 1, costLabel }: Props) {
  const color = ELEMENT_COLOR[card.element];
  const unit = isUnit(card.category);
  const a = (attack ?? card.attack) * scale;
  const h = (health ?? card.health) * scale;
  const lines = cardEffectLines(card.effects, card.category === 'spell', scale);
  return (
    <div
      className={`card card-${size} rarity-${card.rarity} ${dim ? 'dim' : ''} ${selected ? 'selected' : ''} ${highlight ? 'highlight' : ''} ${onClick ? 'clickable' : ''}`}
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
            {card.keywords.length > 0 && <div className="card-kw">{card.keywords.map((k) => KEYWORD_LABEL[k]).join(' · ')}</div>}
            {lines.map((l, i) => (
              <div key={i}>{l}</div>
            ))}
            {size === 'lg' && card.flavor && <div className="card-flavor">{card.flavor}</div>}
            {size === 'lg' && card.tags.length > 0 && <div className="card-tags">{card.tags.map((t) => `[${t}]`).join(' ')}</div>}
          </div>
        )}
        {size === 'sm' && card.keywords.length > 0 && <div className="card-kw-sm">{card.keywords.map((k) => KEYWORD_LABEL[k]).join('·')}</div>}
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
