// SPDX-License-Identifier: AGPL-3.0-or-later
// 소환 대전 카드 한 장(손패·덱·무대 공용)
import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import { ELEMENT_INFO, ROLE_INFO } from '../../game/hero';
import { SKILLS } from '../../game/skills';
import { traitIcon } from '../../game/traits';
import type { Hero } from '../../game/types';
import type { SummonCard } from '../../summon/card';
import type { Unit } from '../../summon/engine';
import { HeroArtView } from '../HeroCard';

interface Props {
  card: SummonCard;
  hero?: Hero;
  unit?: Unit | null;
  /** 무대 위 지금 힘(보너스 포함) */
  power?: number;
  selected?: boolean;
  targetable?: boolean;
  ready?: boolean;
  dim?: boolean;
  onClick?: () => void;
  overlay?: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** 무대 위에서도 코스트(소환력) 표시 — 기본은 항상 표시 */
  showCost?: boolean;
  /** 길게 누르기·끌기 같은 포인터 핸들러 */
  press?: HTMLAttributes<HTMLDivElement>;
}

export function SummonCardView({ card, hero, unit, power, selected, targetable, ready, dim, onClick, overlay, className, style, showCost = true, press }: Props) {
  const el = ELEMENT_INFO[card.element];
  const role = ROLE_INFO[card.role];
  const atk = power ?? card.atk;
  const hp = unit ? unit.hp : card.hp;
  const cls = ['scard', selected && 'selected', targetable && 'targetable', ready && 'ready', dim && 'dim', unit?.awakened && 'awakened', (onClick || press) && 'clickable', className].filter(Boolean).join(' ');
  return (
    <div className={cls} style={{ ['--el' as string]: el.color, ...style }} onClick={onClick} role={onClick || press ? 'button' : undefined} {...press}>
      {hero ? <HeroArtView hero={hero} /> : <div className="art emoji" style={{ background: '#333' }} />}
      {showCost && <span className="scost" title="소환력">⚡{card.cost}</span>}
      <div className="stop">
        <span className="chip" title={role.name}>
          {role.icon}
        </span>
        <span className="chip" title={el.name}>
          {el.icon}
        </span>
        {card.swift && (
          <span className="chip" title="신속: 소환한 턴에도 공격">
            💨
          </span>
        )}
        {card.trait && <span className="chip">{traitIcon(card.trait)}</span>}
        {unit?.awakened && <span className="chip st" title="각성">🔆</span>}
        {unit && unit.shield > 0 && <span className="chip st" title="보호막">🛡{unit.shield}</span>}
        {unit?.charged && <span className="chip st" title="다음 공격 +2">✦</span>}
        {unit?.taunt && <span className="chip st" title="도발">📣</span>}
        {unit?.reflect && <span className="chip st" title="반사">🪞</span>}
        {(unit?.bound || unit?.stunned) && <span className="chip st" title="속박">⛓️</span>}
      </div>
      <div className="sbottom">
        <div className="sname">{card.name}</div>
        <div className="sskill">
          {SKILLS[card.skill].icon} {SKILLS[card.skill].name}
        </div>
        <div className="sstats">
          <span className={'pow' + (atk > card.atk ? ' up' : '')}>⚔{atk}</span>
          <span className={'hp' + (unit && unit.hp < unit.maxHp ? ' hurt' : '')}>❤{hp}</span>
        </div>
      </div>
      {overlay}
    </div>
  );
}
