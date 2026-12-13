import { useEffect, useRef, useState } from 'react';
import { useBack } from './back';
import { clampRules, RULE_FIELDS, STANDARD_RULES } from '../data/presets';
import { newId } from '../engine/designer';
import { CATEGORY_LABEL, STYLE_DESC, STYLE_LABEL } from '../engine/labels';
import { CATEGORIES, GAME_STYLES, type Category, type GameStyle, type MutatorId, type RulePreset, type Rules } from '../engine/types';
import { MUTATOR_IDS, MUTATORS } from '../data/mutators';
import { actions, useApp } from '../store/store';
import { allPresets } from './lookup';
import { RuleModules } from './RuleModules';
import { checkModules, isRankedOk, moduleSummary } from '../engine/modules';

export function RulesPage() {
  const app = useApp();
  const presets = allPresets(app);
  const [edit, setEdit] = useState<RulePreset | null>(null);
  useBack(!!edit, () => setEdit(null));
  const editorRef = useRef<HTMLDivElement>(null);
  const editId = edit?.id;
  // 편집기를 열면 맨 아래 편집 화면으로 자동 이동하고 이름 칸에 커서
  useEffect(() => {
    if (!editId) return;
    const el = editorRef.current;
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    el?.querySelector('input')?.focus({ preventScroll: true });
  }, [editId]);
  const newRule = () => setEdit({ id: newId('preset'), name: '새 규칙', description: '', builtin: false, rules: { ...STANDARD_RULES } });

  return (
    <div className="page">
      <h2>규칙과 프리셋</h2>
      <p className="muted">새 규칙을 처음부터 만들거나, 공식 프리셋을 복사해서 숫자를 바꿔 나만의 하우스 룰을 만들 수 있습니다. 덱 검사와 대전에서 고를 수 있어요.</p>
      <div className="row">
        <button className="primary" onClick={newRule}>＋ 새 규칙 만들기</button>
      </div>
      <div className="preset-list">
        {presets.map((p) => (
          <div key={p.id} className="preset">
            <b>{p.name}</b> {p.builtin && <span className="tag">공식</span>}{' '}
            {!isRankedOk(p.rules) && <span className="tag warn" title="룰 모듈을 써서 랭크전에는 쓰지 않아요">🎲 모듈 · 랭크 제외</span>}
            <div className="muted">{p.description}</div>
            <div className="small">{ruleSummary(p.rules)}</div>
            <div className="row">
              <button onClick={() => setEdit({ ...p, id: newId('preset'), name: `${p.name} (수정)`, builtin: false, rules: { ...p.rules } })}>복사해서 수정</button>
              {!p.builtin && <button onClick={() => setEdit(p)}>편집</button>}
              {!p.builtin && <button className="danger" onClick={() => actions.deletePreset(p.id)}>삭제</button>}
            </div>
          </div>
        ))}
      </div>
      {edit && (
        <div className="box rule-editor" ref={editorRef}>
          <h3>{presets.some((p) => p.id === edit.id) ? '규칙 편집' : '새 규칙'}</h3>
          <label>
            이름
            <input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value.slice(0, 30) })} />
          </label>
          <label>
            설명
            <input value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value.slice(0, 80) })} />
          </label>
          <label>
            대전 방식
            <select
              value={edit.rules.style ?? 'growth'}
              onChange={(e) => {
                const style = e.target.value as GameStyle;
                setEdit({ ...edit, rules: { ...edit.rules, style, statScale: style === 'tribute' ? edit.rules.statScale ?? 500 : undefined } });
              }}
            >
              {GAME_STYLES.map((g) => (
                <option key={g} value={g}>{STYLE_LABEL[g]}</option>
              ))}
            </select>
            <small className="muted">{STYLE_DESC[edit.rules.style ?? 'growth']}</small>
          </label>
          {edit.rules.style === 'tribute' && (
            <label>
              수치 표시 배율 <small>(1~1000, 체력 16 × 500 = 8000)</small>
              <input type="number" min={1} max={1000} value={edit.rules.statScale ?? 500} onChange={(e) => setEdit({ ...edit, rules: { ...edit.rules, statScale: Number(e.target.value) } })} />
            </label>
          )}
          <div className="rule-grid">
            {RULE_FIELDS.map((f) => (
              <label key={f.key}>
                {f.label} <small>({f.min}~{f.max})</small>
                <input
                  type="number"
                  min={f.min}
                  max={f.max}
                  value={edit.rules[f.key] as number}
                  onChange={(e) => setEdit({ ...edit, rules: { ...edit.rules, [f.key]: Number(e.target.value) } })}
                />
              </label>
            ))}
            <label className="check">
              <input type="checkbox" checked={edit.rules.enforceElements} onChange={(e) => setEdit({ ...edit, rules: { ...edit.rules, enforceElements: e.target.checked } })} />
              속성 제한(리더 + 보조 + 무색)
            </label>
          </div>
          <h4>카테고리</h4>
          <div className="rule-grid">
            {CATEGORIES.map((c) => (
              <div key={c} className="cat-rule">
                <label className="check">
                  <input
                    type="checkbox"
                    checked={!(edit.rules.bannedCategories ?? []).includes(c)}
                    onChange={(e) => {
                      const cur = edit.rules.bannedCategories ?? [];
                      const next: Category[] = e.target.checked ? cur.filter((x) => x !== c) : [...cur, c];
                      setEdit({ ...edit, rules: { ...edit.rules, bannedCategories: next } });
                    }}
                  />
                  {CATEGORY_LABEL[c]} 허용
                </label>
                <label>
                  코스트 보정 <small>(−2~+2)</small>
                  <input
                    type="number"
                    min={-2}
                    max={2}
                    value={edit.rules.costMod?.[c] ?? 0}
                    onChange={(e) => setEdit({ ...edit, rules: { ...edit.rules, costMod: { ...edit.rules.costMod, [c]: Number(e.target.value) } } })}
                  />
                </label>
              </div>
            ))}
          </div>
          <h4>변이 규칙 <small>(처음부터 켜 둘 규칙)</small></h4>
          <div className="rule-grid">
            {MUTATOR_IDS.map((m) => (
              <label key={m} className="check" title={MUTATORS[m].rule}>
                <input
                  type="checkbox"
                  checked={(edit.rules.mutators ?? []).includes(m)}
                  onChange={(e) => {
                    const cur = edit.rules.mutators ?? [];
                    const next: MutatorId[] = e.target.checked ? [...cur, m] : cur.filter((x) => x !== m);
                    setEdit({ ...edit, rules: { ...edit.rules, mutators: next } });
                  }}
                />
                <span>
                  <b>{MUTATORS[m].name}</b> <small>{MUTATORS[m].rule}</small>
                </span>
              </label>
            ))}
          </div>
          <RuleModules rules={edit.rules} onChange={(rules) => setEdit({ ...edit, rules })} myCards={app.cards} />
          <div className="row">
            <button
              className="primary"
              disabled={checkModules(edit.rules).errors.length > 0}
              title={checkModules(edit.rules).errors.length ? '룰 모듈 충돌을 먼저 풀어 주세요' : ''}
              onClick={() => {
                actions.savePreset({ ...edit, builtin: false, rules: clampRules(edit.rules) });
                setEdit(null);
              }}
            >
              저장
            </button>
            <button onClick={() => setEdit({ ...edit, rules: { ...STANDARD_RULES } })}>스탠다드 값으로</button>
            <button onClick={() => setEdit(null)}>취소</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** 프리셋의 특수 규칙을 한 줄로 */
export function ruleSummary(r: Rules): string {
  const k = r.statScale ?? 1;
  const parts = [STYLE_LABEL[r.style ?? 'growth'], `체력 ${r.leaderHp * k}`, `덱 ${r.deckSize}장`, `같은 카드 ${r.copies}장`, `시작 에테르 ${r.startEther}/${r.maxEther}`];
  if (r.drawPerTurn !== 1) parts.push(`턴당 ${r.drawPerTurn}장`);
  if (r.frontSlots + r.backSlots !== 6) parts.push(`전장 ${r.frontSlots + r.backSlots}칸`);
  if (!r.enforceElements) parts.push('속성 제한 없음');
  if (r.tagSynergy !== 1) parts.push(`동료 ×${r.tagSynergy}`);
  if (r.skillCost !== 2) parts.push(`리더 스킬 ${r.skillCost}`);
  if (r.maxUnits) parts.push(`유닛 최대 ${r.maxUnits}장`);
  for (const c of r.bannedCategories ?? []) parts.push(`${CATEGORY_LABEL[c]} 금지`);
  for (const [c, v] of Object.entries(r.costMod ?? {})) if (v) parts.push(`${CATEGORY_LABEL[c as Category]} 코스트 ${v > 0 ? '+' : ''}${v}`);
  for (const m of r.mutators ?? []) parts.push(MUTATORS[m].name);
  if (r.chaosEvery) parts.push(`${r.chaosEvery}라운드마다 변이 추가`);
  for (const m of r.modules ?? []) parts.push(moduleSummary(m, r.customDice));
  parts.push(r.turnSeconds ? `턴 ${r.turnSeconds}초` : '시간 무제한');
  return parts.join(' · ');
}
