// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react';
import type { Unit } from '../game/battle';
import { ELEMENT_INFO, ROLE_INFO } from '../game/hero';
import { SKILLS } from '../game/skills';
import { traitIcon, traitShort, traitText } from '../game/traits';
import type { Hero } from '../game/types';

export function HeroArtView({ hero }: { hero: Hero }) {
  if (hero.art.kind === 'image') return <div className="art" style={{ backgroundImage: `url(${hero.art.url})` }} />;
  return (
    <div className="art emoji" style={{ background: hero.art.bg }}>
      <span>{hero.art.emoji}</span>
    </div>
  );
}

interface Props {
  hero: Hero;
  unit?: Unit | null;
  size?: 'sm' | 'md' | 'lg';
  selected?: boolean;
  dim?: boolean;
  targetable?: boolean;
  onClick?: () => void;
  /** 카드 위에 붙는 표시(명령 칩 등) */
  badge?: ReactNode;
  /** 떠오르는 숫자 등 연출 */
  overlay?: ReactNode;
  /** 오른쪽 위 작은 표시(예상치 등) */
  corner?: ReactNode;
  /** 예상 HP(체력 막대에 줄어들 부분을 표시) */
  ghostHp?: number;
  className?: string;
  /** 필살기 효과 설명도 카드에 보여 줌 */
  skillText?: boolean;
  /** 🤖 AI 해석 표시(캐릭터 관리 화면에서만 켬) */
  showAi?: boolean;
}

export function HeroCard({ hero, unit, size = 'md', selected, dim, targetable, onClick, badge, overlay, corner, ghostHp, className, skillText, showAi }: Props) {
  const el = ELEMENT_INFO[hero.element];
  const role = ROLE_INFO[hero.role];
  const sk = SKILLS[hero.skill];
  const hp = unit ? unit.hp : hero.hp;
  const max = unit ? unit.maxHp : hero.hp;
  const pow = hero.pow + (unit?.awakened ? 1 : 0);
  const cls = ['hero', size, selected && 'selected', dim && 'dim', targetable && 'targetable', unit?.awakened && 'awakened', unit && unit.hp <= 0 && 'down', onClick && 'clickable', className].filter(Boolean).join(' ');
  return (
    <div className={cls} style={{ ['--el' as string]: el.color }} onClick={onClick} role={onClick ? 'button' : undefined}>
      <HeroArtView hero={hero} />
      <div className="hero-top">
        <span className="chip" title={role.name}>
          {role.icon}
        </span>
        <span className="chip" title={el.name}>
          {el.icon}
        </span>
        {showAi && hero.aiModel && (
          <span className="chip ai" title={`AI 해석: ${hero.aiModel}`}>
            🤖
          </span>
        )}
        {hero.trait && (
          <span className="chip" title={`특성: ${traitText(hero.trait)}`}>
            {traitIcon(hero.trait)}
          </span>
        )}
        {unit?.charged && <span className="chip st" title="집중: 다음 공격 +3">✦</span>}
        {unit?.awakened && <span className="chip st" title="각성: POW +1, 필살기 -1">🔆</span>}
        {unit?.bound && <span className="chip st" title="속박: 이번 라운드 행동 불가">⛓️</span>}
        {unit && unit.guardStreak > 0 && <span className="chip st" title="지침: 다음 막기는 절반만">💤</span>}
      </div>
      {badge && <div className="hero-badge">{badge}</div>}
      {corner && <div className="hero-corner">{corner}</div>}
      <div className="hero-bottom">
        <div className="hero-name">{hero.name}</div>
        {size !== 'sm' && (
          <div className="hero-skill" title={sk.text}>
            {sk.icon} {sk.name} <b>{Math.max(1, sk.cost - (unit?.awakened ? 1 : 0))}</b>
          </div>
        )}
        {skillText && <div className="hero-skill-text">{sk.text}</div>}
        {skillText && hero.trait && <div className="hero-trait-text">✧ {traitShort(hero.trait)}</div>}
        <div className="hero-stats">
          <span className="pow" title="힘">⚔{pow}</span>
          <span className="spd" title="속도">💨{hero.spd}</span>
          <span className="hp" title="체력">
            ❤{hp}
            {unit && hp !== max ? `/${max}` : ''}
          </span>
        </div>
        {unit && (
          <div className="hpbar">
            <i style={{ width: `${Math.max(0, (100 * (ghostHp ?? hp)) / max)}%` }} />
            {ghostHp !== undefined && ghostHp < hp && <i className="ghost" style={{ width: `${(100 * (hp - Math.max(0, ghostHp))) / max}%` }} />}
          </div>
        )}
      </div>
      {overlay}
    </div>
  );
}
