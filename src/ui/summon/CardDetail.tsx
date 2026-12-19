// SPDX-License-Identifier: AGPL-3.0-or-later
// 카드 상세보기: 카드를 길게 누르면(PC는 오른쪽 클릭) 열립니다.
import type { ReactNode } from 'react';
import { BEATS, ELEMENT_INFO, ROLE_INFO } from '../../game/hero';
import { SKILLS } from '../../game/skills';
import type { Element, Hero } from '../../game/types';
import { summonTraitText, type SummonCard } from '../../summon/card';
import { skillCost, SUMMON_SKILLS, type Unit } from '../../summon/engine';
import { SUMMON_ROLE_TEXT } from './DeckEditor';
import { SummonCardView } from './SummonCardView';

interface Props {
  card: SummonCard;
  hero?: Hero;
  unit?: Unit | null;
  /** 무대 위 지금 힘 */
  power?: number;
  /** 어디에 있는 카드인지(제목 옆에 작게) */
  where?: string;
  onClose: () => void;
  children?: ReactNode;
}

const weakTo = (el: Element) => (Object.keys(BEATS) as Element[]).filter((a) => BEATS[a]?.includes(el));

export function CardDetail({ card, hero, unit, power, where, onClose, children }: Props) {
  const el = ELEMENT_INFO[card.element];
  const role = ROLE_INFO[card.role];
  const sk = SUMMON_SKILLS[card.skill];
  const strong = BEATS[card.element] ?? [];
  const weak = weakTo(card.element);
  const status: string[] = [];
  if (unit) {
    if (unit.awakened) status.push('🔆 각성: 힘 +1, 필살기 기세 -1');
    if (unit.shield > 0) status.push(`🛡 보호막 ${unit.shield}`);
    if (unit.charged) status.push('✦ 다음 공격 +2');
    if (unit.taunt) status.push('📣 도발 중: 적은 이 캐릭터부터 공격, 받는 피해 -1');
    if (unit.reflect) status.push('🪞 반사 준비: 처음 받는 공격을 되돌려 줌');
    if (unit.bound || unit.stunned) status.push('⛓️ 속박: 다음 내 턴에 공격·필살기 불가');
    if (unit.bonusAtk > 0) status.push(`💪 특성으로 힘 +${unit.bonusAtk}`);
    if (unit.skillUsed) status.push('이번 턴 필살기를 썼어요');
  }
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal card-detail" onClick={(e) => e.stopPropagation()}>
        <div className="cd-top">
          <SummonCardView card={card} hero={hero} unit={unit} power={power} showCost className="cd-card" />
          <div className="cd-head">
            <h3 className="modal-title">
              {card.name} {where && <small className="muted">{where}</small>}
            </h3>
            <div className="cd-stats">
              <span className="energy">⚡{card.cost}</span>
              <span className="pow">⚔{power ?? card.atk}{power !== undefined && power !== card.atk ? <small className="muted"> (기본 {card.atk})</small> : null}</span>
              <span className="hp">❤{unit ? `${unit.hp}/${unit.maxHp}` : card.hp}</span>
            </div>
            {card.swift && <div className="small">💨 <b>신속</b>: 소환한 턴에도 공격할 수 있어요</div>}
            <div className="small">
              {el.icon} <b>{el.name}</b>
              {strong.length > 0 && <> · {strong.map((e) => ELEMENT_INFO[e].icon + ELEMENT_INFO[e].name).join(', ')}에 강함(+1)</>}
              {weak.length > 0 && <> · {weak.map((e) => ELEMENT_INFO[e].icon + ELEMENT_INFO[e].name).join(', ')}에 약함</>}
            </div>
          </div>
        </div>
        <ul className="cd-list small">
          <li>
            {role.icon} <b>{role.name}</b> — {SUMMON_ROLE_TEXT[card.role]}
          </li>
          <li>
            {SKILLS[card.skill].icon} <b>{SKILLS[card.skill].name}</b> (기세 ✦{unit ? skillCost(unit) : sk.cost}) — {sk.text}
          </li>
          {card.trait && (
            <li>
              ✧ <b>특성</b> — {summonTraitText(card.trait)}
            </li>
          )}
          {card.tags.length > 0 && (
            <li>
              🔗 <b>인연</b> — {card.tags.map((t) => `#${t}`).join(' ')} (이웃 칸에 같은 태그 아군이 있으면 힘 +1)
            </li>
          )}
        </ul>
        {status.length > 0 && (
          <div className="cd-status small">
            {status.map((t) => (
              <div key={t}>{t}</div>
            ))}
          </div>
        )}
        <div className="row cd-btns">
          {children}
          <button onClick={onClose}>닫기</button>
        </div>
      </div>
    </div>
  );
}
