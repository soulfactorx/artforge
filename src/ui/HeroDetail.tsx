// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { BUDGET, ELEMENT_INFO, ROLE_INFO } from '../game/hero';
import { SKILLS } from '../game/skills';
import type { Hero } from '../game/types';
import { HeroCard } from './HeroCard';

export function StatShape({ hero }: { hero: Hero }) {
  const parts = [
    { k: '체력', v: hero.alloc.hp, c: 'hp' },
    { k: '힘', v: hero.alloc.pow, c: 'pow' },
    { k: '속도', v: hero.alloc.spd, c: 'spd' },
  ];
  return (
    <div className="shape" title={`포인트 ${BUDGET} 배분`}>
      {parts.map((p) => (
        <i key={p.k} className={p.c} style={{ flex: p.v || 0.0001 }}>
          {p.v ? `${p.k} ${p.v}` : ''}
        </i>
      ))}
    </div>
  );
}

interface Props {
  hero: Hero;
  inTeam: boolean;
  teamFull: boolean;
  onClose: () => void;
  onToggleTeam: () => void;
  onRename?: (name: string) => void;
  onDelete?: () => void;
}

export function HeroDetail({ hero, inTeam, teamFull, onClose, onToggleTeam, onRename, onDelete }: Props) {
  const [name, setName] = useState(hero.name);
  const role = ROLE_INFO[hero.role];
  const sk = SKILLS[hero.skill];
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal detail" onClick={(e) => e.stopPropagation()}>
        <div className="detail-top">
          <HeroCard hero={hero} size="lg" />
          <div className="detail-info">
            {onRename ? (
              <input value={name} maxLength={14} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== hero.name && onRename(name.trim())} />
            ) : (
              <h3>{hero.name}</h3>
            )}
            <p className="muted">{hero.flavor}</p>
            <p>
              ❤ 체력 {hero.hp} · ⚔ 힘 {hero.pow} · 💨 속도 {hero.spd}
              <br />
              <span className="muted small">체력은 0이 되면 쓰러져요. 힘은 공격 피해량, 속도는 행동 순서(높을수록 먼저)예요.</span>
            </p>
            <StatShape hero={hero} />
            <p>
              {role.icon} <b>{role.name}</b>: {role.passive}
              <br />
              <span className="muted">교대 등장기: {role.entry}</span>
            </p>
            <p>
              ★ 필살기 {sk.icon} <b>{sk.name}</b> (기세 {sk.cost}): {sk.text}
              <br />
              <span className="muted small">대전에서 이 캐릭터를 누르면 명령 버튼 넷째 칸에 나와요. 기세가 모자라면 흐리게 보여요.</span>
            </p>
            <p>
              {ELEMENT_INFO[hero.element].icon} {ELEMENT_INFO[hero.element].name}
              {hero.tags.length > 0 && <span className="muted"> · 인연 태그: {hero.tags.join(', ')}</span>}
            </p>
          </div>
        </div>
        {hero.notes && hero.notes.length > 0 && (
          <details>
            <summary>이 캐릭터가 만들어진 근거</summary>
            <ul className="small">
              {hero.notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          </details>
        )}
        <div className="row">
          <button className="primary" disabled={!inTeam && teamFull} onClick={onToggleTeam}>
            {inTeam ? '팀에서 빼기' : teamFull ? '팀이 가득 찼어요' : '팀에 넣기'}
          </button>
          {onDelete && (
            <button className="danger" onClick={onDelete}>
              삭제
            </button>
          )}
          <button onClick={onClose}>닫기</button>
        </div>
      </div>
    </div>
  );
}
