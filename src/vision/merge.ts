// AI 비전 결과 + 공식 결과 → 카드 특성. AI는 '해석'만 하고 수치는 여전히 엔진이 정합니다.
import { PRIVACY_REASON_LABEL } from '../engine/privacy';
import type { CardTraits } from '../engine/designer';
import { CATEGORY_LABEL, ELEMENT_LABEL } from '../engine/labels';
import { normalizeTags } from '../data/tags';
import type { VisionResult } from './schema';

export function traitsFromVision(formula: CardTraits, v: VisionResult): { traits: CardTraits; notes: string[] } {
  const presence = 0.7 * v.presence + 0.3 * formula.presence;
  const aggression = 0.6 * v.aggression + 0.4 * formula.aggression;
  const hints = [...v.keyword_hints];
  for (const k of formula.keywordHints) if (!hints.includes(k)) hints.push(k);
  const tags = normalizeTags([...v.tags, ...formula.tags]);
  const traits: CardTraits = {
    ...formula,
    category: v.category,
    element: v.element,
    presence,
    aggression,
    keywordHints: hints.slice(0, 4),
    count: Math.min(3, v.count),
    tags,
    name: v.names[0] || formula.name,
    flavor: v.flavor || formula.flavor,
  };
  const diceWords = /주사위|카드|복권|보드게임|게임|도박|룰렛|슬롯/;
  const diceSeen = [v.subject, ...v.tags].some((t) => diceWords.test(t));
  traits.dice = diceSeen || aggression >= 0.75 || !!formula.dice;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const notes = [
    `AI: 피사체 "${v.subject}", 분위기 ${v.mood || '-'}, 포즈 ${v.pose || '-'}`,
    `AI 카테고리: ${CATEGORY_LABEL[v.category]} (확신도 ${pct(v.category_confidence)})`,
    `AI 속성: ${ELEMENT_LABEL[v.element]}`,
    `존재감 = 0.7×AI(${pct(v.presence)}) + 0.3×공식(${pct(formula.presence)}) = ${pct(presence)}`,
    `공격 성향 = 0.6×AI(${pct(v.aggression)}) + 0.4×공식(${pct(formula.aggression)}) = ${pct(aggression)}`,
    `AI 키워드 후보: ${v.keyword_hints.join(', ') || '없음'} / 개체 수 ${v.count}`,
    `이름 후보: ${v.names.join(' · ')}`,
  ];
  if (v.private_only) notes.push(`개인용으로 표시: ${v.private_reasons.map((r) => PRIVACY_REASON_LABEL[r]).join(', ') || '사유 미기재'}${v.private_note ? ` — ${v.private_note}` : ''}`);
  if (traits.dice) notes.push(diceSeen ? '주사위 성향: 주사위·카드·복권 같은 게임 소품이 보여 피해 효과가 주사위 피해로 나와요' : '주사위 성향: 아주 역동적인 장면이라 피해 효과가 주사위 피해로 나와요');
  return { traits, notes };
}
