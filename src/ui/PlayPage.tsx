// SPDX-License-Identifier: AGPL-3.0-or-later
// 대전 준비: 내 팀 6명 확인 → 상대 공개와 밴 → 4명 선발·배치 → 대전
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AI_LEVELS, chooseBan, chooseLineup, type AiLevel } from '../game/ai';
import { createBattle, type BattleState } from '../game/battle';
import { Rng } from '../game/rng';
import { SAMPLE_HEROES } from '../game/samples';
import type { Hero } from '../game/types';
import { actions, allHeroes, heroById, matchSave, useApp } from '../store/store';
import { BattleView } from './BattleView';
import { HeroCard } from './HeroCard';
import { TeamPicker } from './TeamPicker';
import { HeroDetail } from './HeroDetail';

type Step = 'team' | 'ban' | 'lineup' | 'battle';
interface SavedMatch {
  v: 1;
  step: Exclude<Step, 'team'>;
  foeTeam: Hero[];
  foeName: string;
  myBan: number | null;
  foeBan: number | null;
  lineup: (Hero | null)[];
  foeLineup: Hero[];
  battle: BattleState | null;
}
const SLOT_NAMES = ['왼쪽', '가운데', '오른쪽', '대기석'];
const FOE_NAMES = ['떠돌이 악단', '골목 탐험대', '새벽 원정대', '바닷가 패거리', '숲속 동아리', '밤하늘 클럽'];

export function PlayPage({ onInMatch }: { onInMatch?: (on: boolean) => void } = {}) {
  const app = useApp();
  const [step, setStep] = useState<Step>('team');
  const [editing, setEditing] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [freshTeam, setFreshTeam] = useState<{ id: string; prev: string } | null>(null);
  const [foeTeam, setFoeTeam] = useState<Hero[]>([]);
  const [foeName, setFoeName] = useState('');
  const [myBan, setMyBan] = useState<number | null>(null);
  const [foeBan, setFoeBan] = useState<number | null>(null);
  const [lineup, setLineup] = useState<(Hero | null)[]>([null, null, null, null]);
  const [battle, setBattle] = useState<BattleState | null>(null);
  const [foeLineup, setFoeLineup] = useState<Hero[]>([]);

  // 하던 대전: 라운드마다 저장하고, 앱을 다시 열면 이어해요
  const live = useRef<BattleState | null>(null);
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    void matchSave.load<SavedMatch>().then((m) => {
      if (m && m.v === 1 && m.step && !(m.battle && m.battle.winner !== null)) {
        setFoeTeam(m.foeTeam);
        setFoeName(m.foeName);
        setMyBan(m.myBan);
        setFoeBan(m.foeBan);
        setLineup(m.lineup);
        setFoeLineup(m.foeLineup);
        live.current = m.battle;
        setBattle(m.battle);
        setStep(m.step === 'battle' && !m.battle ? 'lineup' : m.step);
      }
      setRestored(true);
    });
  }, []);
  const snapshot = (): SavedMatch | null => (step === 'team' ? null : { v: 1, step, foeTeam, foeName, myBan, foeBan, lineup, foeLineup, battle: step === 'battle' ? live.current : null });
  useEffect(() => {
    if (!restored) return;
    const m = snapshot();
    if (m) matchSave.save(m);
    else matchSave.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restored, step, foeTeam, foeName, myBan, foeBan, lineup, foeLineup, battle]);
  const onProgress = (s: BattleState) => {
    live.current = s;
    if (s.winner !== null) matchSave.clear();
    else {
      const m = snapshot();
      if (m) matchSave.save({ ...m, battle: s });
    }
  };

  // 대전 중 뒤로가기: 앱을 닫지 않고 한 단계 뒤로(대전 화면에서는 메뉴 열기)
  const [menuSignal, setMenuSignal] = useState(0);
  const inMatch = step !== 'team' && !editing;
  useEffect(() => onInMatch?.(inMatch), [inMatch, onInMatch]);
  const pushed = useRef(false);
  const ignorePop = useRef(false);
  const stepRef = useRef(step);
  stepRef.current = step;
  useEffect(() => {
    if (inMatch && !pushed.current) {
      history.pushState({ artforgeMatch: 1 }, '', location.href);
      pushed.current = true;
    } else if (!inMatch && pushed.current) {
      pushed.current = false;
      ignorePop.current = true;
      history.back();
    }
  }, [inMatch]);
  useEffect(() => {
    const onPop = () => {
      if (ignorePop.current) {
        ignorePop.current = false;
        return;
      }
      if (!pushed.current) return;
      const st = stepRef.current;
      if (st === 'ban') {
        pushed.current = false;
        setStep('team');
        return;
      }
      history.pushState({ artforgeMatch: 1 }, '', location.href);
      if (st === 'battle') setMenuSignal((n) => n + 1);
      else if (st === 'lineup') setStep('ban');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const myTeam = useMemo(() => app.team.map((id) => heroById(id, app)).filter((h): h is Hero => !!h), [app]);
  const teamOk = myTeam.length === 6;
  const activeTeam = app.teams.find((t) => t.id === app.activeTeamId);
  // 상대 팀: 'random'이면 샘플 캐릭터로 꾸린 팀, 아니면 내가 만든 팀을 AI가 써요
  const foePick = app.foeTeamId;
  const setFoePick = actions.setFoeTeam;
  const teamHeroes = (members: string[]) => members.map((id) => heroById(id, app)).filter((h): h is Hero => !!h);
  const foeSource = app.teams.find((t) => t.id === foePick && teamHeroes(t.members).length === 6) ?? null;

  const startBan = () => {
    const rng = new Rng(Math.floor(Math.random() * 1e9));
    if (foeSource) {
      setFoeTeam(teamHeroes(foeSource.members));
      setFoeName(`🤖 ${foeSource.name}`);
    } else {
      // 상대 팀: 샘플 캐릭터 중 내 팀에 없는 6명
      const pool = SAMPLE_HEROES.filter((h) => !app.team.includes(h.id));
      setFoeTeam(rng.shuffle([...pool]).slice(0, 6));
      setFoeName(rng.pick(FOE_NAMES));
    }
    setMyBan(null);
    setFoeBan(chooseBan(myTeam, rng));
    setLineup([null, null, null, null]);
    setStep('ban');
  };

  const myPool = myTeam.filter((_, i) => i !== foeBan);
  const foePool = foeTeam.filter((_, i) => i !== myBan);

  const toggleLineup = (h: Hero) => {
    const i = lineup.findIndex((x) => x?.id === h.id);
    const next = [...lineup];
    if (i >= 0) next[i] = null;
    else {
      const empty = next.findIndex((x) => !x);
      if (empty < 0) return;
      next[empty] = h;
    }
    setLineup(next);
  };

  const begin = (mine: Hero[] = lineup as Hero[], foes?: Hero[]) => {
    const rng = new Rng(Math.floor(Math.random() * 1e9));
    const f = foes ?? chooseLineup(foePool, rng);
    setFoeLineup(f);
    const b = createBattle({ name: '나', heroes: mine }, { name: foeName, isAI: true, heroes: f }, rng.int(1e9));
    live.current = b;
    setBattle(b);
    setStep('battle');
  };

  if (editing)
    return (
      <TeamPicker
        all={allHeroes(app)}
        initial={app.team}
        name={activeTeam?.name}
        onDone={(ids, name) => {
          actions.saveTeam(app.activeTeamId, { members: ids, name });
          setEditing(false);
          setFreshTeam(null);
        }}
        onCancel={() => {
          // 방금 만든 빈 팀을 취소하면 지우고 원래 팀으로
          if (freshTeam) {
            actions.deleteTeam(freshTeam.id);
            actions.setActiveTeam(freshTeam.prev);
          }
          setFreshTeam(null);
          setEditing(false);
        }}
      />
    );

  if (step === 'battle' && battle)
    return (
      <BattleView
        key={battle.rng}
        initial={battle}
        level={app.aiLevel}
        onExit={() => setStep('team')}
        onRematch={() => begin(lineup as Hero[], foeLineup)}
        onProgress={onProgress}
        menuSignal={menuSignal}
      />
    );

  if (step === 'ban')
    return (
      <FitScreen>
        <h2 className="fit-title">상대 팀 공개 · 밴</h2>
        <p className="muted fit-sub">
          <b>{foeName}</b>의 6명 중 이번 판에서 뺄 1명을 누르세요.
        </p>
        <div className="fit-grid">
          {foeTeam.map((h, i) => (
            <HeroCard key={h.id} hero={h} size="md" selected={myBan === i} onClick={() => setMyBan(i)} badge={myBan === i ? <span className="order ban">밴</span> : null} />
          ))}
        </div>
        <div className="fit-label muted small">상대가 밴한 내 캐릭터</div>
        <div className="fit-row">
          {myTeam.map((h, i) => (
            <HeroCard key={h.id} hero={h} size="sm" dim={i === foeBan} badge={i === foeBan ? <span className="order ban">밴</span> : null} />
          ))}
        </div>
        <div className="row tight">
          <button className="primary grow" disabled={myBan === null} onClick={() => setStep('lineup')}>
            다음: 4명 고르기
          </button>
          <button onClick={() => setStep('team')}>뒤로</button>
        </div>
      </FitScreen>
    );

  if (step === 'lineup')
    return (
      <FitScreen>
        <h2 className="fit-title">출전 4명과 자리 정하기</h2>
        <p className="muted fit-sub">누르는 순서대로 왼쪽 → 가운데 → 오른쪽 → 대기석</p>
        <div className="fit-slots">
          {lineup.map((h, i) => (
            <div key={i} className="fit-slot">
              <span className="muted small">{SLOT_NAMES[i]}</span>
              {h ? <HeroCard hero={h} size="sm" onClick={() => toggleLineup(h)} /> : <div className="slot empty">비었음</div>}
            </div>
          ))}
        </div>
        <div className="fit-grid">
          {myPool.map((h) => {
            const at = lineup.findIndex((x) => x?.id === h.id);
            return <HeroCard key={h.id} hero={h} size="md" selected={at >= 0} onClick={() => toggleLineup(h)} badge={at >= 0 ? <span className="order">{SLOT_NAMES[at]}</span> : null} />;
          })}
        </div>
        <div className="fit-label muted small">상대 후보 (밴 제외)</div>
        <div className="fit-row">
          {foePool.map((h) => (
            <HeroCard key={h.id} hero={h} size="sm" />
          ))}
        </div>
        <div className="row tight">
          <button className="primary grow" disabled={lineup.some((x) => !x)} onClick={() => begin()}>
            대전 시작!
          </button>
          <button
            onClick={() => {
              const auto = chooseLineup(myPool, new Rng(Math.floor(Math.random() * 1e9)));
              setLineup(auto);
            }}
          >
            자동 배치
          </button>
          <button onClick={() => setStep('ban')}>뒤로</button>
        </div>
      </FitScreen>
    );

  return (
    <FitTab>
      <p className="muted fit-sub">
        내 팀 6명으로 AI와 겨뤄요. 카드를 누르면 자세히 볼 수 있어요. 상대로 내가 만든 다른 팀을 고르면 AI가 그 팀을 써요. 서로 1명씩 밴하고 4명이 출전, 상대 3명을 먼저 쓰러뜨리면 승리!
      </p>
      <div className="row between fit-head">
        <div className="team-switch">
          <select
            value={app.activeTeamId}
            aria-label="대전할 팀"
            onChange={(e) => {
              if (e.target.value === '__new') {
                const prev = app.activeTeamId;
                const id = actions.addTeam();
                actions.setActiveTeam(id);
                setFreshTeam({ id, prev });
                setEditing(true);
              } else actions.setActiveTeam(e.target.value);
            }}
          >
            {app.teams.map((t) => (
              <option key={t.id} value={t.id}>
                👥 {t.name} ({t.members.length}/6)
              </option>
            ))}
            <option value="__new">＋ 새 팀 만들기</option>
          </select>
        </div>
        <button onClick={() => setEditing(true)}>편집</button>
      </div>
      <div className="fit-grid">
        {myTeam.map((h) => (
          <HeroCard key={h.id} hero={h} size="md" onClick={() => setInfo(h.id)} />
        ))}
        {Array.from({ length: Math.max(0, 6 - myTeam.length) }, (_, i) => (
          <button key={`e${i}`} className="slot empty" onClick={() => setEditing(true)}>
            + 추가
          </button>
        ))}
      </div>
      <div className="row fit-foe">
        <span className="muted small">상대</span>
        <select value={foeSource ? foeSource.id : 'random'} aria-label="상대 팀" onChange={(e) => setFoePick(e.target.value)}>
          <option value="random">🎲 AI가 꾸린 팀 (매번 바뀜)</option>
          {app.teams.map((t) => {
            const n = teamHeroes(t.members).length;
            return (
              <option key={t.id} value={t.id} disabled={n < 6}>
                🤖 내 팀 「{t.name}」{n < 6 ? ` (${n}/6, 6명 필요)` : t.id === app.activeTeamId ? ' (같은 팀끼리)' : ''}
              </option>
            );
          })}
        </select>
      </div>
      <div className="level fit-level">
        <span>AI 난이도</span>
        {(Object.keys(AI_LEVELS) as AiLevel[]).map((lv) => (
          <button key={lv} className={app.aiLevel === lv ? 'on' : ''} onClick={() => actions.setAiLevel(lv)} title={AI_LEVELS[lv].text}>
            {AI_LEVELS[lv].name}
          </button>
        ))}
      </div>
      <p className="muted small fit-sub">{AI_LEVELS[app.aiLevel].text}</p>
      {info && heroById(info, app) && (
        <HeroDetail
          hero={heroById(info, app)!}
          inGame
          inTeam={app.team.includes(info)}
          teamFull={app.team.length >= 6}
          onClose={() => setInfo(null)}
          onToggleTeam={() => {
            actions.setTeam(app.team.includes(info) ? app.team.filter((x) => x !== info) : [...app.team, info]);
            setInfo(null);
          }}
        />
      )}
      <button className="primary big" disabled={!teamOk} onClick={startBan}>
        {teamOk ? '상대 찾기' : '팀에 캐릭터 6명이 필요해요'}
      </button>
    </FitTab>
  );
}

/** 머리글은 남기고, 그 아래를 스크롤 없이 채우는 화면 */
function FitTab({ children }: { children: ReactNode }) {
  useEffect(() => {
    document.body.classList.add('fit-tab');
    return () => document.body.classList.remove('fit-tab');
  }, []);
  return <div className="fit-screen in-tab">{children}</div>;
}

/** 스크롤 없이 한 화면에 다 들어가는 화면(머리글 숨김) */
function FitScreen({ children }: { children: ReactNode }) {
  useEffect(() => {
    document.body.classList.add('in-battle');
    return () => document.body.classList.remove('in-battle');
  }, []);
  return <div className="fit-screen">{children}</div>;
}
