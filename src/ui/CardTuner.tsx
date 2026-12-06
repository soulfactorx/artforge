// 카드 다듬기 폼: 카드 만들기와 카드 고치기에서 같이 씁니다.
// 능력치는 직접 입력하지 않고, 공식의 입력값(코스트·공격 성향·키워드·카테고리)만 바꿔 예산 공식으로 다시 계산합니다.
import type { CardTraits, DesignOptions } from '../engine/designer';
import { CATEGORY_LABEL, KEYWORD_LABEL, RARITY_LABEL } from '../engine/labels';
import { CATEGORIES, type Card, type Keyword } from '../engine/types';

interface Props {
  card: Card;
  traits: CardTraits;
  opts: DesignOptions;
  names?: string[];
  onChange: (p: { traits?: CardTraits; opts?: DesignOptions }) => void;
}

export function CardTuner({ card, traits, opts, names, onChange }: Props) {
  const baseCost = card.origin?.baseCost ?? card.cost;
  const candidates = card.origin?.keywordCandidates ?? [];
  const slots = card.rarity === 'common' || card.rarity === 'rare' ? 1 : 2;
  const setOpts = (o: Partial<DesignOptions>) => onChange({ opts: { ...opts, ...o } });
  const setTraits = (t: Partial<CardTraits>) => onChange({ traits: { ...traits, ...t } });

  const toggleKw = (k: Keyword) => {
    const cur = opts.keywords ?? card.keywords;
    const next = cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k].slice(-slots);
    setOpts({ keywords: next });
  };

  return (
    <>
      <label>
        이름 <small>(20자)</small>
        <input value={traits.name} maxLength={20} onChange={(e) => setTraits({ name: e.target.value })} />
      </label>
      {names && names.length > 1 && (
        <div className="chips">
          {names.map((n) => (
            <button key={n} className={n === traits.name ? 'on' : ''} onClick={() => setTraits({ name: n })}>
              {n}
            </button>
          ))}
        </div>
      )}
      <label>
        플레이버
        <input value={traits.flavor} maxLength={60} onChange={(e) => setTraits({ flavor: e.target.value })} />
      </label>
      <label>
        카테고리 <small>(바꾸면 그 카테고리 예산으로 다시 계산)</small>
        <select
          value={traits.category}
          onChange={(e) => onChange({ traits: { ...traits, category: e.target.value as CardTraits['category'] }, opts: { ...opts, keywords: undefined, cost: undefined } })}
        >
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABEL[c]}
            </option>
          ))}
        </select>
      </label>
      <label>
        코스트 {card.cost} <small>(원래 {baseCost}, ±2까지)</small>
        <input
          type="range"
          min={Math.max(traits.category === 'spell' ? 1 : 0, baseCost - 2)}
          max={Math.min(10, baseCost + 2)}
          value={card.cost}
          onChange={(e) => setOpts({ cost: Number(e.target.value) })}
        />
      </label>
      {card.category !== 'spell' && (
        <label>
          공격 ↔ 체력 배분 <small>{card.attack} / {card.health}</small>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round((opts.aggression ?? traits.aggression) * 100)}
            onChange={(e) => setOpts({ aggression: Number(e.target.value) / 100 })}
          />
        </label>
      )}
      {card.category !== 'spell' && candidates.length > 0 && (
        <div>
          키워드 <small>(후보 중 최대 {slots}개, {RARITY_LABEL[card.rarity]})</small>
          <div className="chips">
            {candidates.map((k) => (
              <button key={k} className={card.keywords.includes(k) ? 'on' : ''} onClick={() => toggleKw(k)}>
                {KEYWORD_LABEL[k]}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
