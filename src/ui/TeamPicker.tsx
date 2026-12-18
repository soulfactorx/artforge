// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useRef, useState } from 'react';
import { threat } from '../game/ai';
import { ROLE_INFO } from '../game/hero';
import type { Hero, Role } from '../game/types';
import { HeroCard } from './HeroCard';
import { HeroDetail } from './HeroDetail';
import { HeroFilter, useHeroQuery } from './HeroFilter';

const ROLES = Object.keys(ROLE_INFO) as Role[];

/** 빈자리를 역할이 고르게 섞이도록 채움 */
function autoFill(ids: string[], pool: Hero[], all: Hero[]): string[] {
  const out = [...ids];
  const roleOf = (id: string) => all.find((h) => h.id === id)?.role;
  while (out.length < 6) {
    const left = pool.filter((h) => !out.includes(h.id));
    if (!left.length) break;
    const count = (r: Role) => out.filter((id) => roleOf(id) === r).length;
    const need = Math.min(...ROLES.map(count));
    const best = left
      .map((h) => ({ h, v: threat(h) + (count(h.role) === need ? 20 : 0) + Math.random() * 3 }))
      .sort((a, b) => b.v - a.v)[0].h;
    out.push(best.id);
  }
  return out;
}

function usePerPage() {
  const calc = () => (window.innerHeight < 700 ? 6 : 9);
  const [n, setN] = useState(calc);
  useEffect(() => {
    const on = () => setN(calc());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return n;
}

export function TeamPicker({ all, initial, name: initialName, onDone, onCancel }: { all: Hero[]; initial: string[]; name?: string; onDone: (ids: string[], name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState(initialName ?? '내 팀');
  const [ids, setIds] = useState(initial.filter((id) => all.some((h) => h.id === id)));
  const [info, setInfo] = useState<string | null>(null);
  const { query, setQuery, filtered: list } = useHeroQuery(all);
  const toggle = (id: string) => setIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= 6 ? cur : [...cur, id]));
  const PER = usePerPage();
  const pages = Math.max(1, Math.ceil(list.length / PER));
  const [page, setPage] = useState(0);
  const pg = Math.min(page, pages - 1);
  const shown = list.slice(pg * PER, pg * PER + PER);
  const team = ids.map((id) => all.find((h) => h.id === id)).filter((h): h is Hero => !!h);
  const infoHero = info ? all.find((h) => h.id === info) : null;
  const touch = useRef<number | null>(null);

  useEffect(() => setPage(0), [query]);
  useEffect(() => {
    document.body.classList.add('in-battle');
    return () => document.body.classList.remove('in-battle');
  }, []);

  const roleCount = (r: Role) => team.filter((h) => h.role === r).length;
  const avg = (k: 'pow' | 'spd' | 'hp') => (team.length ? (team.reduce((t, h) => t + h[k], 0) / team.length).toFixed(1) : '-');

  return (
    <div className="fit-screen team-picker">
      <div className="row between fit-head">
        <input className="tp-name" value={name} maxLength={12} onChange={(e) => setName(e.target.value)} aria-label="팀 이름" />
        <b className="tp-count">{ids.length}/6</b>
        <span className="tp-summary muted small">
          {ROLES.map((r) => (
            <span key={r} className={roleCount(r) === 0 && team.length ? 'warn' : ''}>
              {ROLE_INFO[r].icon}
              {roleCount(r)}
            </span>
          ))}{' '}
          · 평균 ⚔{avg('pow')} 💨{avg('spd')} ❤{avg('hp')}
        </span>
      </div>
      <div className="fit-row">
        {Array.from({ length: 6 }, (_, i) =>
          team[i] ? (
            <HeroCard key={team[i].id} hero={team[i]} size="sm" onClick={() => toggle(team[i].id)} corner={<span className="remove-x">✕</span>} />
          ) : (
            <div key={i} className="slot empty">
              {i + 1}
            </div>
          ),
        )}
      </div>
      <HeroFilter query={query} onChange={setQuery} count={list.length} total={all.length} compact />
      <div
        className={`fit-grid ${PER === 9 ? 'nine' : ''}`}
        onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touch.current === null) return;
          const dx = e.changedTouches[0].clientX - touch.current;
          touch.current = null;
          if (dx < -50 && pg < pages - 1) setPage(pg + 1);
          if (dx > 50 && pg > 0) setPage(pg - 1);
        }}
      >
        {shown.map((h) => {
          const at = ids.indexOf(h.id);
          return (
            <HeroCard
              key={h.id}
              hero={h}
              size="md"
              skillText
              selected={at >= 0}
              dim={at < 0 && ids.length >= 6}
              onClick={() => toggle(h.id)}
              badge={at >= 0 ? <span className="order">{at + 1}</span> : null}
              corner={
                <button
                  className="info-btn"
                  aria-label={`${h.name} 자세히`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setInfo(h.id);
                  }}
                >
                  ⓘ
                </button>
              }
            />
          );
        })}
        {shown.length === 0 && <div className="tp-empty muted">조건에 맞는 캐릭터가 없어요.</div>}
      </div>
      <div className="row tight center-row pager">
        <button disabled={pg === 0} onClick={() => setPage(pg - 1)} aria-label="이전 쪽">
          ◀
        </button>
        <span className="muted small">
          {pg + 1} / {pages} · {list.length}명
        </span>
        <button disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)} aria-label="다음 쪽">
          ▶
        </button>
      </div>
      <div className="row tight">
        <button className="primary grow" onClick={() => onDone(ids, name.trim() || initialName || '내 팀')}>
          {ids.length === 6 ? '저장' : `저장 (${ids.length}/6)`}
        </button>
        <button disabled={ids.length >= 6} onClick={() => setIds(autoFill(ids, list.filter((h) => !ids.includes(h.id)).length >= 6 - ids.length ? list : all, all))} title="빈자리를 역할이 고르게 채워요">
          자동 채우기
        </button>
        <button onClick={() => setIds([])}>비우기</button>
        <button onClick={onCancel}>취소</button>
      </div>
      {infoHero && (
        <HeroDetail
          hero={infoHero}
          inTeam={ids.includes(infoHero.id)}
          teamFull={ids.length >= 6}
          onClose={() => setInfo(null)}
          onToggleTeam={() => toggle(infoHero.id)}
        />
      )}
    </div>
  );
}
