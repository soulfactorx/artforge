// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { BASE, BUDGET, ELEMENT_INFO, makeHero, POW_COST, ROLE_INFO } from '../game/hero';
import { SKILL_IDS, SKILLS } from '../game/skills';
import { traitText } from '../game/traits';
import { ELEMENTS, ROLES, type Element, type Hero, type Role, type SkillId } from '../game/types';
import { HeroCard } from './HeroCard';

export function StatShape({ hero }: { hero: Hero }) {
  const parts = [
    { k: '체력', v: hero.alloc.hp, c: 'hp' },
    { k: '힘', v: hero.alloc.pow, c: 'pow' },
    { k: '속도', v: hero.alloc.spd, c: 'spd' },
  ];
  const a = hero.alloc;
  const total = a.hp + a.pow + a.spd;
  const gains = [a.hp && `체력 ${a.hp}점 → HP +${a.hp * 2}`, a.pow && `힘 ${a.pow}점 → POW +${a.pow / POW_COST}`, a.spd && `속도 ${a.spd}점 → SPD +${a.spd}, HP +${a.spd}`].filter(Boolean);
  return (
    <div className="shape-box">
      <div className="muted small">
        포인트 배분 {total}점{hero.trait ? ` (+ 특성 ${hero.trait.cost}점 = ${BUDGET}점)` : ''}
      </div>
      <div className="shape" title={`기본 HP ${BASE.hp} · POW ${BASE.pow} · SPD ${BASE.spd}에 더해요`}>
        {parts.map((p) => (
          <i key={p.k} className={p.c} style={{ flex: p.v || 0.0001 }}>
            {p.v ? (p.v <= 1 ? `${p.v}` : `${p.k} ${p.v}점`) : ''}
          </i>
        ))}
      </div>
      <div className="muted small shape-gain">
        기본 HP {BASE.hp} · POW {BASE.pow} · SPD {BASE.spd}에 {gains.join(' · ')}
      </div>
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
  /** 내 캐릭터 고치기(이름·소개·속성·역할·필살기·태그) */
  onSave?: (hero: Hero) => void;
  /** AI로 다시 해석(비전 모델이 있을 때) */
  onReinterpret?: () => Promise<void>;
  /** AI 해석 지우기(공식 결과로 되돌리기) */
  onRemoveAi?: () => Promise<void>;
  /** 게임 화면에서 볼 때: AI 해석 표시를 숨겨요 */
  inGame?: boolean;
}

export function HeroDetail({ hero, inTeam, teamFull, onClose, onToggleTeam, onRename, onDelete, onSave, onReinterpret, onRemoveAi, inGame }: Props) {
  const [name, setName] = useState(hero.name);
  const [editing, setEditing] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState('');
  if (editing && onSave)
    return (
      <HeroEditor
        hero={hero}
        onCancel={() => setEditing(false)}
        onSave={(h) => {
          onSave(h);
          setEditing(false);
        }}
      />
    );
  const runAi = async (fn = onReinterpret) => {
    if (!fn) return;
    setAiBusy(true);
    setAiError('');
    try {
      await fn();
    } catch (e) {
      setAiError((e as Error).message);
    } finally {
      setAiBusy(false);
    }
  };
  const role = ROLE_INFO[hero.role];
  const sk = SKILLS[hero.skill];
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal detail" onClick={(e) => e.stopPropagation()}>
        <div className="detail-top">
          <HeroCard hero={hero} size="lg" showAi={!inGame} />
          <div className="detail-info">
            {onRename && !onSave ? (
              <input value={name} maxLength={14} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== hero.name && onRename(name.trim())} />
            ) : (
              <h3>{hero.name}</h3>
            )}
            <p className="muted">{hero.flavor}</p>
            {hero.source === 'photo' && !inGame && <p className={`made-by ${hero.aiModel ? 'ai' : ''}`}>{hero.aiModel ? `🤖 AI 해석 (${hero.aiModel})` : '📐 공식으로 만듦 (AI 안 씀)'}</p>}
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
              {hero.trait && (
                <>
                  ✧ <b>고유 특성</b>: {traitText(hero.trait)} <span className="muted small">(스탯 {hero.trait.cost}포인트)</span>
                  <br />
                </>
              )}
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
        {aiError && <p className="small danger-text">실패: {aiError}</p>}
        <div className="row">
          <button className="primary" disabled={!inTeam && teamFull} onClick={onToggleTeam}>
            {inTeam ? '팀에서 빼기' : teamFull ? '팀이 가득 찼어요' : '팀에 넣기'}
          </button>
          {onSave && <button onClick={() => setEditing(true)}>✏️ 변경</button>}
          {onReinterpret && (
            <button disabled={aiBusy} onClick={() => void runAi(onReinterpret)}>
              {aiBusy ? 'AI 처리 중…' : '🤖 AI로 재해석'}
            </button>
          )}
          {onRemoveAi && hero.aiModel && (
            <button disabled={aiBusy} onClick={() => confirm('AI 해석을 지우고 공식으로 만든 모습으로 되돌릴까요?') && void runAi(onRemoveAi)}>
              📐 AI 해석 지우기
            </button>
          )}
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

/** 내 캐릭터 고치기. 스탯 포인트 배분과 특성은 사진이 정한 그대로 둬요 */
function HeroEditor({ hero, onSave, onCancel }: { hero: Hero; onSave: (h: Hero) => void; onCancel: () => void }) {
  const [d, setD] = useState({ name: hero.name, flavor: hero.flavor, element: hero.element, role: hero.role, skill: hero.skill, tags: hero.tags.join(', ') });
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }));
  const save = () => {
    const tags = [...new Set(d.tags.split(',').map((t) => t.trim()).filter(Boolean))].slice(0, 4);
    const next = makeHero({ ...hero, name: d.name.trim() || hero.name, flavor: d.flavor.trim(), element: d.element, role: d.role, skill: d.skill, tags, alloc: hero.alloc, trait: hero.trait ?? null });
    onSave({ ...next, notes: [...(hero.notes ?? []).filter((n) => !n.startsWith('직접 고침')), '직접 고침: 이름·소개·속성·역할·필살기·태그'] });
  };
  const preview: Hero = { ...hero, name: d.name, element: d.element, role: d.role, skill: d.skill };
  return (
    <div className="modal-bg" onClick={onCancel}>
      <div className="modal detail" onClick={(e) => e.stopPropagation()}>
        <h3 className="modal-title">캐릭터 변경</h3>
        <div className="detail-top">
          <HeroCard hero={preview} size="lg" showAi />
          <div className="detail-info edit-form">
            <label>
              이름
              <input value={d.name} maxLength={14} onChange={(e) => set({ name: e.target.value })} />
            </label>
            <label>
              소개
              <input value={d.flavor} maxLength={60} onChange={(e) => set({ flavor: e.target.value })} />
            </label>
            <label>
              속성
              <select value={d.element} onChange={(e) => set({ element: e.target.value as Element })}>
                {ELEMENTS.map((el) => (
                  <option key={el} value={el}>
                    {ELEMENT_INFO[el].icon} {ELEMENT_INFO[el].name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              역할
              <select value={d.role} onChange={(e) => set({ role: e.target.value as Role })}>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_INFO[r].icon} {ROLE_INFO[r].name} — {ROLE_INFO[r].passive}
                  </option>
                ))}
              </select>
            </label>
            <label>
              필살기
              <select value={d.skill} onChange={(e) => set({ skill: e.target.value as SkillId })}>
                {SKILL_IDS.map((k) => (
                  <option key={k} value={k}>
                    {SKILLS[k].icon} {SKILLS[k].name} (기세 {SKILLS[k].cost})
                  </option>
                ))}
              </select>
            </label>
            <p className="muted small">{SKILLS[d.skill].text}</p>
            <label>
              인연 태그(쉼표로 구분)
              <input value={d.tags} onChange={(e) => set({ tags: e.target.value })} />
            </label>
            <p className="muted small">스탯(체력·힘·속도)과 고유 특성은 사진이 정한 그대로예요. 바꾸고 싶으면 AI로 재해석해 보세요.</p>
          </div>
        </div>
        <div className="row">
          <button className="primary" onClick={save}>
            저장
          </button>
          <button onClick={onCancel}>취소</button>
        </div>
      </div>
    </div>
  );
}
