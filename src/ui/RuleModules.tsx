// SPDX-License-Identifier: AGPL-3.0-or-later
// 룰 편집기의 모듈 부분(설계서 8.5): 모듈 서랍 → 내 룰, 파라미터 패널, 분포 그래프, 결과표, 충돌 경고, 커스텀·사진 주사위, 시뮬레이션.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useBack } from './back';
import {
  chance,
  DIE_SYMBOLS,
  distribution,
  ELEMENT_DICE,
  expectation,
  formatDice,
  NUMBER_SIDES,
  parseDice,
  photoDie,
  READ_LABEL,
  READ_TYPES,
  SYMBOL_ICON,
  SYMBOL_LABEL,
  type CustomDie,
  type DieSymbol,
  type ReadMode,
} from '../engine/dice';
import {
  averageMult,
  CATEGORY_NAME,
  checkModules,
  COMEBACK_LABEL,
  comebackGap,
  comebackLow,
  MULT_MODE_LABEL,
  MULT_TABLES,
  type Comeback,
  type MultMode,
  defaultModule,
  effectLabel,
  HOOK_LABEL,
  isRankedOk,
  luckIndex,
  MODULE_IDS,
  MODULES,
  rowFor,
  type ModEffect,
  type ModuleConfig,
  type ModuleId,
  type TableRow,
} from '../engine/modules';
import { newId } from '../engine/designer';
import { ELEMENT_LABEL, effectText, TARGET_LABEL } from '../engine/labels';
import { ELEMENTS, type Action, type Card, type Effect, type Element, type Rules, type TargetKind } from '../engine/types';
import type { SimReport } from '../engine/sim';

const CORE = '코어: 턴 진행 · 카드 사용 · 유닛 전투';
const EVENT_ACTIONS: Action[] = ['damage', 'heal', 'draw', 'buff', 'debuff', 'freeze', 'armor', 'gainEther', 'rollDamage', 'grantBarrier'];
const ACTION_NAME: Partial<Record<Action, string>> = {
  damage: '피해',
  heal: '회복',
  draw: '드로우',
  buff: '강화',
  debuff: '약화',
  freeze: '빙결',
  armor: '방어도',
  gainEther: '에테르',
  rollDamage: '주사위 피해',
  grantBarrier: '방벽',
};
const EVENT_TARGETS: TargetKind[] = ['myLeader', 'enemyLeader', 'randomEnemy', 'randomEnemyUnit', 'randomAllyUnit', 'allEnemyUnits', 'allAllyUnits', 'none'];

export function RuleModules({ rules, onChange, myCards }: { rules: Rules; onChange: (r: Rules) => void; myCards: Card[] }) {
  const mods = rules.modules ?? [];
  const [selId, setSelId] = useState<ModuleId | null>(mods[0]?.id ?? null);
  const [dragOver, setDragOver] = useState(false);
  const sel = mods.find((m) => m.id === selId) ?? null;
  const check = useMemo(() => checkModules(rules), [rules]);
  const luck = luckIndex(rules);

  const setMods = (next: ModuleConfig[]) => onChange({ ...rules, modules: next });
  const add = (id: ModuleId) => {
    if (mods.some((m) => m.id === id)) return setSelId(id);
    setMods([...mods, defaultModule(id)]);
    setSelId(id);
  };
  const remove = (id: ModuleId) => {
    setMods(mods.filter((m) => m.id !== id));
    if (selId === id) setSelId(null);
  };
  const update = (m: ModuleConfig) => setMods(mods.map((x) => (x.id === m.id ? m : x)));

  return (
    <div className="rule-modules">
      <h4>
        룰 모듈 <small>(주사위 등 규칙 항목을 더하고 빼기)</small>
      </h4>
      <div className="row wrap mod-badges">
        <span className={`tag ${isRankedOk(rules) ? 'ok' : 'warn'}`}>{isRankedOk(rules) ? '공식 구성: 랭크전 가능' : '모듈 사용: 캐주얼·친구 대전 전용(랭크전 제외)'}</span>
        <span className="tag" title="결과가 운에 기대는 정도(추정). 시뮬레이션으로 실제 값을 잴 수 있어요">운 지수 약 {Math.round(luck * 100)}%</span>
      </div>
      <div className="mod-layout">
        <div className="mod-drawer">
          <div className="mod-drawer-title">모듈 서랍 <small>끌어다 놓거나 ＋</small></div>
          {(['flow', 'resource', 'deck', 'event', 'combat', 'victory'] as const).map((cat) => (
            <div key={cat}>
              <div className="mod-cat">{CATEGORY_NAME[cat]}</div>
              {MODULE_IDS.filter((id) => MODULES[id].category === cat).map((id) => {
                const on = mods.some((m) => m.id === id);
                return (
                  <div key={id} className={`mod-item ${on ? 'in' : ''}`} draggable={!on} onDragStart={(e) => e.dataTransfer.setData('text/x-module', id)} title={MODULES[id].summary}>
                    <span>
                      {MODULES[id].usesDice ? '🎲 ' : ''}
                      {MODULES[id].name}
                    </span>
                    <button className="small-btn" disabled={on} onClick={() => add(id)} aria-label={`${MODULES[id].name} 넣기`}>
                      {on ? '✓' : '＋'}
                    </button>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        <div
          className={`mod-mine ${dragOver ? 'over' : ''}`}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('text/x-module')) {
              e.preventDefault();
              setDragOver(true);
            }
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            setDragOver(false);
            const id = e.dataTransfer.getData('text/x-module') as ModuleId;
            if (MODULE_IDS.includes(id)) add(id);
          }}
        >
          <div className="mod-chip core">🔒 {CORE}</div>
          {mods.length === 0 && <div className="muted small">모듈이 없으면 공식 규칙 그대로예요. 왼쪽 서랍에서 모듈을 끌어다 놓으세요.</div>}
          {mods.map((m) => (
            <div key={m.id} className={`mod-chip ${selId === m.id ? 'on' : ''}`} onClick={() => setSelId(m.id)}>
              <span>
                <b>{MODULES[m.id].name}</b> <small>{HOOK_LABEL[MODULES[m.id].hook]}</small>
              </span>
              <button
                className="small-btn"
                aria-label={`${MODULES[m.id].name} 빼기`}
                onClick={(e) => {
                  e.stopPropagation();
                  remove(m.id);
                }}
              >
                ×
              </button>
            </div>
          ))}
          {check.errors.map((t, i) => (
            <div key={i} className="mod-alert bad">⚠ {t}</div>
          ))}
          {check.warnings.map((t, i) => (
            <div key={i} className="mod-alert">ℹ {t}</div>
          ))}
          {check.suggestions.length > 0 && (
            <div className="row wrap">
              {check.suggestions.map((s, i) => (
                <button key={i} onClick={() => s.remove && remove(s.remove)}>
                  제안: {s.text}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="mod-panel">
          {sel ? <ModulePanel m={sel} rules={rules} onChange={update} /> : <p className="muted small">모듈을 고르면 여기에서 주사위와 결과표를 바꿀 수 있어요.</p>}
        </div>
      </div>
      <DiceShelf rules={rules} onChange={onChange} myCards={myCards} />
      <SimBox rules={rules} disabled={check.errors.length > 0} />
    </div>
  );
}

function ModulePanel({ m, rules, onChange }: { m: ModuleConfig; rules: Rules; onChange: (m: ModuleConfig) => void }) {
  const def = MODULES[m.id];
  const [text, setText] = useState(m.dice);
  useEffect(() => setText(m.dice), [m.id, m.dice]);
  const spec = parseDice(m.dice);
  const custom = [...ELEMENT_DICE, ...(rules.customDice ?? [])];
  const dist = useMemo(() => (spec ? distribution(spec, m.read, rules.customDice) : null), [m.dice, m.read, rules.customDice]);

  return (
    <div className="mod-params">
      <b>{def.name}</b> <small className="muted">· {HOOK_LABEL[def.hook]}</small>
      <p className="small">{def.summary}</p>
      {def.nLabel && def.nRange && (
        <label>
          {def.nLabel} <small>({def.nRange[0]}~{def.nRange[1]})</small>
          <input type="number" min={def.nRange[0]} max={def.nRange[1]} value={m.n ?? def.defaults.n} onChange={(e) => onChange({ ...m, n: Math.max(def.nRange![0], Math.min(def.nRange![1], Math.round(Number(e.target.value) || 0))) })} />
        </label>
      )}
      {m.id === 'mult-dice' && (
        <div className="row wrap">
          <label>
            배율 모드
            <select
              value={m.mode ?? 'custom'}
              onChange={(e) => {
                const mode = e.target.value as MultMode;
                onChange({ ...m, mode, ...(mode === 'gentle' || mode === 'dramatic' ? { table: structuredClone(MULT_TABLES[mode]), dice: '1d6', read: { type: 'sum' } } : mode === 'raw' ? { dice: '1d6', read: { type: 'sum' } } : {}) });
              }}
            >
              {(Object.keys(MULT_MODE_LABEL) as MultMode[]).map((k) => (
                <option key={k} value={k}>
                  {MULT_MODE_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
          <label>
            역전 보정
            <select value={m.comeback ?? 'normal'} onChange={(e) => onChange({ ...m, comeback: e.target.value as Comeback })}>
              {(Object.keys(COMEBACK_LABEL) as Comeback[]).map((k) => (
                <option key={k} value={k}>
                  {COMEBACK_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
          <div className="small muted">
            평균 배율 ×{averageMult(m, rules.customDice).toFixed(2)}
            {(m.comeback ?? 'normal') !== 'off' &&
              ` · 역전 보정: 코스트가 ${comebackGap(m.comeback ?? 'normal') - 1 > 1 ? `1~${comebackGap(m.comeback ?? 'normal') - 1}` : '1'} 낮으면 최대 눈 ×2.5, ${comebackGap(m.comeback ?? 'normal')} 이상 낮으면 최대 눈 ×3·그다음 눈 ×2. 이때 최대 눈 vs 상대 1~${comebackLow(m.comeback ?? 'normal')}이면 역전 일격(토큰 제외). 리더 체력이 10 이상 뒤지면 두 번 굴려 높은 값.`}
          </div>
        </div>
      )}
      {def.usesDice && (
        <>
          <div className="row wrap dice-pick">
            <label>
              주사위
              <input
                value={text}
                className={parseDice(text) ? '' : 'bad'}
                placeholder="2d6, 1d8+1d4, 1d6+2"
                onChange={(e) => {
                  setText(e.target.value);
                  const p = parseDice(e.target.value);
                  if (p) onChange({ ...m, dice: e.target.value.replace(/\s+/g, '').toLowerCase() });
                }}
              />
            </label>
            <span className="quick-dice">
              {NUMBER_SIDES.map((n) => (
                <button key={n} className="small-btn" onClick={() => onChange({ ...m, dice: `${spec?.terms[0]?.count ?? 1}d${n}` })}>
                  d{n}
                </button>
              ))}
            </span>
            <label>
              개수
              <select value={spec?.terms[0]?.count ?? 1} onChange={(e) => spec && onChange({ ...m, dice: `${e.target.value}d${typeof spec.terms[0].die === 'number' ? spec.terms[0].die : `[${spec.terms[0].die}]`}${spec.bonus ? (spec.bonus > 0 ? `+${spec.bonus}` : spec.bonus) : ''}` })}>
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <label>
              커스텀 주사위
              <select value="" onChange={(e) => e.target.value && onChange({ ...m, dice: `${spec?.terms[0]?.count ?? 1}d[${e.target.value}]`, read: m.read.type === 'sum' ? { type: 'symbol', symbol: 'sword' } : m.read })}>
                <option value="">고르기…</option>
                {custom.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <ReadPicker read={m.read} onChange={(read) => onChange({ ...m, read })} />
          {spec && dist && (
            <DistChart dist={dist} m={m} label={`${formatDice(spec, rules.customDice)} · ${READ_LABEL[m.read.type]} · 기대값 ${expectation(dist).toFixed(2)}`} />
          )}
        </>
      )}
      {def.effects.length > 0 && m.mode !== 'raw' && <TableEditor m={m} onChange={(x) => onChange(x.id === 'mult-dice' ? { ...x, mode: 'custom' } : x)} dist={dist} />}
      <button className="link small" onClick={() => onChange(defaultModule(m.id))}>
        기본값으로
      </button>
    </div>
  );
}

function ReadPicker({ read, onChange }: { read: ReadMode; onChange: (r: ReadMode) => void }) {
  return (
    <div className="row wrap">
      <label>
        읽는 방식
        <select
          value={read.type}
          onChange={(e) => {
            const t = e.target.value as ReadMode['type'];
            onChange(t === 'count' ? { type: 'count', min: 5 } : t === 'symbol' ? { type: 'symbol', symbol: 'sword' } : ({ type: t } as ReadMode));
          }}
        >
          {READ_TYPES.map((t) => (
            <option key={t} value={t}>
              {READ_LABEL[t]}
            </option>
          ))}
        </select>
      </label>
      {read.type === 'count' && (
        <label>
          이 값 이상이면 성공
          <input type="number" min={1} max={20} value={read.min} onChange={(e) => onChange({ type: 'count', min: Math.max(1, Math.min(20, Number(e.target.value) || 1)) })} />
        </label>
      )}
      {read.type === 'symbol' && (
        <label>
          셀 기호
          <select value={read.symbol} onChange={(e) => onChange({ type: 'symbol', symbol: e.target.value as DieSymbol })}>
            {DIE_SYMBOLS.map((s) => (
              <option key={s} value={s}>
                {SYMBOL_ICON[s]} {SYMBOL_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

const ROW_COLORS = ['#e0574f', '#9a9ca6', '#4fbf7a', '#f0b54a', '#6aa8ff', '#c98bff'];

/** 확률 분포 막대 그래프. 결과표 구간별로 색을 나눕니다 */
function DistChart({ dist, m, label }: { dist: Map<number, number>; m: ModuleConfig; label: string }) {
  const entries = [...dist.entries()];
  const max = Math.max(...entries.map(([, p]) => p));
  const W = 320;
  const H = 90;
  const bw = W / Math.max(1, entries.length);
  const color = (v: number) => {
    // 공방 대결의 결과표는 굴린 값이 아니라 공격·방어 합계의 차이라서 색으로 나누지 않습니다
    if (m.id === 'duel' || !MODULES[m.id].effects.length) return '#6aa8ff';
    const r = rowFor(m, v);
    if (!r) return '#555a68';
    const e = r.effect;
    if (!e) return '#7d8090';
    const sign = e.kind === 'mult' ? e.value - 1 : e.kind === 'damage' ? e.value : e.kind === 'card' ? 0 : e.value;
    return sign < 0 ? ROW_COLORS[0] : sign > 0 ? ROW_COLORS[2] : ROW_COLORS[3];
  };
  return (
    <figure className="dist">
      <svg viewBox={`0 0 ${W} ${H + 16}`} role="img" aria-label={`확률 분포: ${label}`}>
        {entries.map(([v, p], i) => (
          <g key={v}>
            <rect x={i * bw + 1} y={H - (p / max) * (H - 4)} width={Math.max(1, bw - 2)} height={(p / max) * (H - 4)} fill={color(v)} rx={2}>
              <title>
                {v}: {(p * 100).toFixed(1)}%
              </title>
            </rect>
            {(entries.length <= 24 || i % Math.ceil(entries.length / 12) === 0) && (
              <text x={i * bw + bw / 2} y={H + 12} fontSize="9" textAnchor="middle" fill="#9a9ca6">
                {v}
              </text>
            )}
          </g>
        ))}
      </svg>
      <figcaption className="small muted">{label}</figcaption>
    </figure>
  );
}

function TableEditor({ m, onChange, dist }: { m: ModuleConfig; onChange: (m: ModuleConfig) => void; dist: Map<number, number> | null }) {
  const def = MODULES[m.id];
  const setRow = (i: number, r: TableRow) => onChange({ ...m, table: m.table.map((x, j) => (j === i ? r : x)) });
  const blank = (kind: ModEffect['kind']): ModEffect =>
    kind === 'card' ? { kind: 'card', effect: { trigger: 'play', condition: { type: 'none' }, action: 'damage', target: 'enemyLeader', amount: 1 } } : ({ kind, value: 1 } as ModEffect);
  // 배율표는 효과 없음 = ×1
  return (
    <div className="mod-table">
      <div className="small muted">결과표 {def.valueNote ? `(값 = ${def.valueNote})` : ''}</div>
      <table>
        <thead>
          <tr>
            <th>값</th>
            <th>확률</th>
            <th>이름</th>
            <th>효과</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {m.table.map((r, i) => (
            <tr key={i}>
              <td className="range">
                <input type="number" value={r.min} onChange={(e) => setRow(i, { ...r, min: Number(e.target.value) })} aria-label="최소" />~
                <input type="number" value={r.max} onChange={(e) => setRow(i, { ...r, max: Number(e.target.value) })} aria-label="최대" />
              </td>
              <td className="small">{dist && m.id !== 'duel' ? `${(chance(dist, r.min, r.max) * 100).toFixed(0)}%` : '-'}</td>
              <td>
                <input className="label-in" value={r.label ?? ''} maxLength={12} placeholder="-" onChange={(e) => setRow(i, { ...r, label: e.target.value || undefined })} />
              </td>
              <td>
                <select value={r.effect?.kind ?? ''} onChange={(e) => setRow(i, { ...r, effect: e.target.value ? blank(e.target.value as ModEffect['kind']) : null })}>
                  <option value="">효과 없음</option>
                  {def.effects.map((k) => (
                    <option key={k} value={k}>
                      {k === 'card' ? '카드 효과' : k === 'mult' ? '공격력 ×N' : effectLabel(blank(k)).replace(/[+-]?\d+/, 'N')}
                    </option>
                  ))}
                </select>
                {r.effect?.kind === 'mult' && (
                  <input
                    type="number"
                    className="num-in"
                    min={0}
                    max={4}
                    step={0.5}
                    value={r.effect.value}
                    aria-label="배율"
                    onChange={(e) => setRow(i, { ...r, effect: { kind: 'mult', value: Math.round(Math.max(0, Math.min(4, Number(e.target.value) || 0)) * 20) / 20 } })}
                  />
                )}
                {r.effect && r.effect.kind !== 'card' && r.effect.kind !== 'mult' && (
                  <input
                    type="number"
                    className="num-in"
                    min={r.effect.kind === 'damage' ? -5 : 0}
                    max={5}
                    value={r.effect.value}
                    onChange={(e) => setRow(i, { ...r, effect: { ...(r.effect as { kind: 'damage'; value: number }), value: Math.max(r.effect!.kind === 'damage' ? -5 : 0, Math.min(5, Math.round(Number(e.target.value) || 0))) } })}
                  />
                )}
                {r.effect?.kind === 'card' && <CardEffectPicker e={r.effect.effect} onChange={(effect) => setRow(i, { ...r, effect: { kind: 'card', effect } })} />}
              </td>
              <td>
                <button className="small-btn" aria-label="줄 지우기" onClick={() => onChange({ ...m, table: m.table.filter((_, j) => j !== i) })}>
                  ×
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button
        className="small-btn"
        disabled={m.table.length >= 24}
        onClick={() => {
          const last = m.table[m.table.length - 1];
          const from = last ? last.max + 1 : dist ? [...dist.keys()][0] : 1;
          onChange({ ...m, table: [...m.table, { min: from, max: from, effect: null }] });
        }}
      >
        ＋ 줄 추가
      </button>
    </div>
  );
}

function CardEffectPicker({ e, onChange }: { e: Effect; onChange: (e: Effect) => void }) {
  return (
    <span className="card-eff">
      <select value={e.action} onChange={(ev) => {
        const action = ev.target.value as Action;
        onChange({ ...e, action, amount: action === 'rollDamage' ? 1 : e.amount, ...(action === 'rollDamage' ? { amount2: 6 } : action === 'buff' ? { amount2: e.amount2 ?? 1 } : { amount2: undefined }) });
      }}>
        {EVENT_ACTIONS.map((a) => (
          <option key={a} value={a}>
            {ACTION_NAME[a]}
          </option>
        ))}
      </select>
      <select value={e.target} onChange={(ev) => onChange({ ...e, target: ev.target.value as TargetKind })}>
        {EVENT_TARGETS.map((t) => (
          <option key={t} value={t}>
            {TARGET_LABEL[t] || '대상 없음'}
          </option>
        ))}
      </select>
      <input type="number" className="num-in" min={1} max={e.action === 'rollDamage' ? 3 : 10} value={e.amount} onChange={(ev) => onChange({ ...e, amount: Math.max(1, Math.min(e.action === 'rollDamage' ? 3 : 10, Math.round(Number(ev.target.value) || 1))) })} />
      {e.action === 'rollDamage' && (
        <select value={e.amount2 ?? 6} onChange={(ev) => onChange({ ...e, amount2: Number(ev.target.value) })}>
          {NUMBER_SIDES.map((n) => (
            <option key={n} value={n}>
              d{n}
            </option>
          ))}
        </select>
      )}
      {e.action === 'buff' && <input type="number" className="num-in" min={0} max={10} value={e.amount2 ?? 0} onChange={(ev) => onChange({ ...e, amount2: Math.max(0, Math.min(10, Number(ev.target.value) || 0)) })} />}
      <small className="muted"> {effectText(e, { bare: true })}</small>
    </span>
  );
}

/** 커스텀 면 주사위·사진 주사위 만들기 */
function DiceShelf({ rules, onChange, myCards }: { rules: Rules; onChange: (r: Rules) => void; myCards: Card[] }) {
  const dice = rules.customDice ?? [];
  const [edit, setEdit] = useState<CustomDie | null>(null);
  const [picking, setPicking] = useState<string[] | null>(null);
  useBack(!!edit, () => setEdit(null));
  useBack(!!picking, () => setPicking(null));
  const used = (id: string) => (rules.modules ?? []).some((m) => m.dice.includes(`[${id}]`));
  const save = (d: CustomDie) => {
    const next = dice.some((x) => x.id === d.id) ? dice.map((x) => (x.id === d.id ? d : x)) : [...dice, d];
    onChange({ ...rules, customDice: next });
  };
  const withImg = myCards.filter((c) => c.image);
  return (
    <details className="dice-shelf">
      <summary>
        내 주사위 <small>(커스텀 면 {dice.filter((d) => d.kind !== 'photo').length} · 사진 {dice.filter((d) => d.kind === 'photo').length} · 속성 주사위 7종 기본 제공)</small>
      </summary>
      <div className="row wrap">
        {ELEMENT_DICE.map((d) => (
          <span key={d.id} className="die-card" title={d.faces.map((f) => SYMBOL_LABEL[f.symbol!]).join(', ')}>
            {d.name}: {d.faces.map((f) => SYMBOL_ICON[f.symbol!]).join('')}
          </span>
        ))}
      </div>
      <div className="row wrap">
        {dice.map((d) => (
          <span key={d.id} className="die-card mine">
            <b>{d.name}</b> {d.kind === 'photo' ? '📷' : ''} {d.faces.map((f, i) => (
              <span key={i} className="die-mini">{f.symbol ? SYMBOL_ICON[f.symbol] : f.value}</span>
            ))}
            {d.kind !== 'photo' && <button className="small-btn" onClick={() => setEdit(structuredClone(d))}>고치기</button>}
            <button className="small-btn" disabled={used(d.id)} title={used(d.id) ? '모듈에서 쓰는 중이라 지울 수 없어요' : ''} onClick={() => onChange({ ...rules, customDice: dice.filter((x) => x.id !== d.id) })}>
              지우기
            </button>
          </span>
        ))}
      </div>
      <div className="row wrap">
        <button disabled={dice.length >= 12} onClick={() => setEdit({ id: newId('die').toLowerCase(), name: '내 주사위', kind: 'custom', faces: Array.from({ length: 6 }, (_, i) => ({ value: i + 1, symbol: DIE_SYMBOLS[i % 4] })) })}>
          ＋ 커스텀 면 주사위
        </button>
        <button disabled={dice.length >= 12 || withImg.length < 1} onClick={() => setPicking([])} title={withImg.length ? '' : '내 카드가 있어야 만들 수 있어요'}>
          📷 사진 주사위(내 카드 6장)
        </button>
      </div>
      {edit && (
        <div className="die-editor">
          <label>
            이름
            <input value={edit.name} maxLength={20} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
          </label>
          <label>
            면 수
            <input
              type="number"
              min={2}
              max={20}
              value={edit.faces.length}
              onChange={(e) => {
                const n = Math.max(2, Math.min(20, Number(e.target.value) || 2));
                const faces = Array.from({ length: n }, (_, i) => edit.faces[i] ?? { value: i + 1 });
                setEdit({ ...edit, faces });
              }}
            />
          </label>
          <div className="face-grid">
            {edit.faces.map((f, i) => (
              <div key={i} className="face-edit">
                <small>면 {i + 1}</small>
                <input type="number" min={0} max={20} value={f.value} aria-label={`면 ${i + 1} 숫자`} onChange={(e) => setEdit({ ...edit, faces: edit.faces.map((x, j) => (j === i ? { ...x, value: Math.max(0, Math.min(20, Number(e.target.value) || 0)) } : x)) })} />
                <select value={f.symbol ?? ''} aria-label={`면 ${i + 1} 기호`} onChange={(e) => setEdit({ ...edit, faces: edit.faces.map((x, j) => (j === i ? { ...x, symbol: (e.target.value || undefined) as DieSymbol | undefined } : x)) })}>
                  <option value="">기호 없음</option>
                  {DIE_SYMBOLS.map((s) => (
                    <option key={s} value={s}>
                      {SYMBOL_ICON[s]} {SYMBOL_LABEL[s]}
                    </option>
                  ))}
                </select>
                <select value={f.element ?? ''} aria-label={`면 ${i + 1} 속성`} onChange={(e) => setEdit({ ...edit, faces: edit.faces.map((x, j) => (j === i ? { ...x, element: (e.target.value || undefined) as Element | undefined } : x)) })}>
                  <option value="">속성 없음</option>
                  {ELEMENTS.map((el) => (
                    <option key={el} value={el}>
                      {ELEMENT_LABEL[el]}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <div className="row">
            <button
              className="primary"
              onClick={() => {
                save({ ...edit, name: edit.name.trim().slice(0, 20) || '내 주사위' });
                setEdit(null);
              }}
            >
              주사위 저장
            </button>
            <button onClick={() => setEdit(null)}>취소</button>
          </div>
        </div>
      )}
      {picking && (
        <div className="die-editor">
          <div className="small">
            면으로 쓸 카드 6장을 고르세요({picking.length}/6). 면의 기호는 카드가 정해요: 마법은 ⭐, 공격력이 높으면 ⚔️, 체력이 높으면 🛡️. 속성도 카드를 따라요.
          </div>
          <div className="photo-pick">
            {withImg.slice(0, 60).map((c) => {
              const on = picking.includes(c.id);
              return (
                <button key={c.id} className={`photo-opt ${on ? 'on' : ''}`} disabled={!on && picking.length >= 6} onClick={() => setPicking(on ? picking.filter((x) => x !== c.id) : [...picking, c.id])} title={c.name}>
                  <img src={c.image!.thumb} alt={c.name} />
                </button>
              );
            })}
          </div>
          <div className="row">
            <button
              className="primary"
              disabled={picking.length !== 6}
              onClick={() => {
                const cards = picking.map((id) => myCards.find((c) => c.id === id)!).filter(Boolean);
                save(photoDie(newId('die').toLowerCase(), `사진 주사위 ${dice.filter((d) => d.kind === 'photo').length + 1}`, cards));
                setPicking(null);
              }}
            >
              사진 주사위 만들기
            </button>
            <button onClick={() => setPicking(null)}>취소</button>
          </div>
        </div>
      )}
    </details>
  );
}

/** AI끼리 여러 판을 돌려 평균 게임 길이, 선공 승률, 운 지수를 봅니다 */
function SimBox({ rules, disabled }: { rules: Rules; disabled: boolean }) {
  const [games, setGames] = useState(50);
  const [state, setState] = useState<{ done: number; total: number; report: SimReport | null } | null>(null);
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);
  const run = () => {
    worker.current?.terminate();
    const w = new Worker(new URL('../engine/simWorker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    setState({ done: 0, total: games, report: null });
    w.onmessage = (ev: MessageEvent<{ done: number; report: SimReport }>) => {
      setState({ done: ev.data.done, total: games, report: ev.data.report });
      if (ev.data.done >= games) w.terminate();
    };
    w.postMessage({ rules: JSON.parse(JSON.stringify(rules)), games, seed: 1000 });
  };
  const r = state?.report;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  return (
    <div className="sim-box">
      <div className="row wrap">
        <b>시뮬레이션</b>
        <select value={games} onChange={(e) => setGames(Number(e.target.value))} aria-label="판 수">
          {[20, 50, 100].map((n) => (
            <option key={n} value={n}>
              {n}판
            </option>
          ))}
        </select>
        <button onClick={run} disabled={disabled || (!!state && state.done < state.total)}>
          ▶ AI끼리 돌려 보기
        </button>
        {state && state.done < state.total && (
          <>
            <progress value={state.done} max={state.total} /> <small>{state.done}/{state.total}</small>
            <button className="small-btn" onClick={() => { worker.current?.terminate(); setState(state.report ? { ...state, total: state.done } : null); }}>멈춤</button>
          </>
        )}
      </div>
      {disabled && <div className="small muted">모듈 충돌을 먼저 풀어야 돌릴 수 있어요.</div>}
      {r && (
        <div className="sim-result">
          <span>평균 길이 <b>{(r.avgTurns / 2).toFixed(1)}라운드</b></span>
          <span>선공 승률 <b>{pct(r.firstWinRate)}</b></span>
          <span>운 지수 <b>{pct(r.luck)}</b></span>
          <span>판당 굴림 <b>{r.rollsPerGame.toFixed(0)}번</b></span>
          {r.diceWinRate > 0 && <span>주사위 승리 <b>{pct(r.diceWinRate)}</b></span>}
          {r.drawRate > 0 && <span>무승부·미결 <b>{pct(r.drawRate)}</b></span>}
          <small className="muted">샘플 카드로 만든 덱끼리 {r.games}판. 운 지수 = 굴림이 바꾼 피해·자원 ÷ 전체.</small>
        </div>
      )}
    </div>
  );
}
