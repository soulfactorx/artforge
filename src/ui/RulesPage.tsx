import { useState } from 'react';
import { clampRules, RULE_FIELDS, STANDARD_RULES } from '../data/presets';
import { newId } from '../engine/designer';
import type { RulePreset } from '../engine/types';
import { actions, useApp } from '../store/store';
import { allPresets } from './lookup';

export function RulesPage() {
  const app = useApp();
  const presets = allPresets(app);
  const [edit, setEdit] = useState<RulePreset | null>(null);

  return (
    <div className="page">
      <h2>규칙과 프리셋</h2>
      <p className="muted">공식 프리셋을 바탕으로 숫자를 바꿔 나만의 하우스 룰을 만들 수 있습니다. 덱 검사와 대전에서 고를 수 있어요.</p>
      <div className="preset-list">
        {presets.map((p) => (
          <div key={p.id} className="preset">
            <b>{p.name}</b> {p.builtin && <span className="tag">공식</span>}
            <div className="muted">{p.description}</div>
            <div className="row">
              <button onClick={() => setEdit({ ...p, id: newId('preset'), name: `${p.name} (수정)`, builtin: false, rules: { ...p.rules } })}>복제해서 수정</button>
              {!p.builtin && <button onClick={() => setEdit(p)}>편집</button>}
              {!p.builtin && <button className="danger" onClick={() => actions.deletePreset(p.id)}>삭제</button>}
            </div>
          </div>
        ))}
      </div>
      {edit && (
        <div className="box">
          <h3>룰 편집기</h3>
          <label>
            이름
            <input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value.slice(0, 30) })} />
          </label>
          <label>
            설명
            <input value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value.slice(0, 80) })} />
          </label>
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
          <div className="row">
            <button
              className="primary"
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
