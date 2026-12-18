// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { actions, useApp } from '../store/store';
import { analyzeWithVision, PROVIDERS, testImage, type ProviderKind, type VisionModelConfig } from '../vision/providers';

const blank = (kind: ProviderKind = 'anthropic'): VisionModelConfig => {
  const p = PROVIDERS.find((x) => x.kind === kind)!;
  return { id: `model_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, label: p.name, provider: kind, baseUrl: p.defaultBaseUrl, model: kind === 'anthropic' ? 'claude-opus-5-5' : '', apiKey: '', jsonMode: true };
};

export function SettingsPage() {
  const app = useApp();
  const [edit, setEdit] = useState<VisionModelConfig | null>(null);
  const [test, setTest] = useState<{ id: string; text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  async function runTest(cfg: VisionModelConfig) {
    setBusy(true);
    setTest(null);
    try {
      const r = await analyzeWithVision(cfg, testImage());
      setTest({ id: cfg.id, ok: true, text: JSON.stringify(r, null, 2) });
    } catch (e) {
      setTest({ id: cfg.id, ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const info = edit ? PROVIDERS.find((p) => p.kind === edit.provider)! : null;

  return (
    <div className="page">
      <h2>설정</h2>
      <h3>AI 비전 모델</h3>
      <p>
        AI 없이도 사진으로 캐릭터를 만들 수 있어요. AI 모델을 등록하면 사진 속 피사체(고양이, 음식, 사람…)를 알아보고
        이름, 역할, 속성, 인연 태그를 더 그럴듯하게 정해요. <b>스탯 총합은 언제나 같은 예산 규칙이 정하므로</b> 어떤 모델을 써도 밸런스는 같아요.
      </p>

      <h4>등록된 모델</h4>
      {app.models.length === 0 && <p className="muted">아직 없습니다.</p>}
      <div className="model-list">
        {app.models.map((m) => (
          <div key={m.id} className={`model-row ${app.activeModelId === m.id ? 'on' : ''}`}>
            <label className="check">
              <input type="radio" checked={app.activeModelId === m.id} onChange={() => actions.setActiveModel(m.id)} />
              <b>{m.label}</b> <span className="muted">{PROVIDERS.find((p) => p.kind === m.provider)?.name} · {m.model}</span>
            </label>
            <div className="row">
              <button disabled={busy} onClick={() => runTest(m)}>연결 테스트</button>
              <button onClick={() => setEdit(m)}>편집</button>
              <button className="danger" onClick={() => actions.deleteModel(m.id)}>삭제</button>
            </div>
            {test?.id === m.id && <pre className={test.ok ? 'ok' : 'error'}>{test.ok ? '성공! 응답:\n' : '실패: '}{test.text}</pre>}
          </div>
        ))}
      </div>
      {!edit && <button className="primary" onClick={() => setEdit(blank())}>+ 모델 등록</button>}

      {edit && info && (
        <div className="box">
          <h3>모델 설정</h3>
          <label>
            종류
            <select
              value={edit.provider}
              onChange={(e) => {
                const b = blank(e.target.value as ProviderKind);
                setEdit({ ...b, id: edit.id, apiKey: edit.apiKey });
              }}
            >
              {PROVIDERS.map((p) => (
                <option key={p.kind} value={p.kind}>{p.name}</option>
              ))}
            </select>
          </label>
          <p className="muted">{info.note}</p>
          <label>
            표시 이름
            <input value={edit.label} onChange={(e) => setEdit({ ...edit, label: e.target.value })} />
          </label>
          <label>
            엔드포인트(Base URL)
            <input value={edit.baseUrl} onChange={(e) => setEdit({ ...edit, baseUrl: e.target.value.trim() })} />
          </label>
          <label>
            모델 이름
            <input value={edit.model} placeholder={info.modelPlaceholder} onChange={(e) => setEdit({ ...edit, model: e.target.value.trim() })} />
          </label>
          <label>
            API 키 {info.needsKey ? '' : <small>(로컬은 보통 비워 둠)</small>}
            <input type="password" value={edit.apiKey} autoComplete="off" onChange={(e) => setEdit({ ...edit, apiKey: e.target.value.trim() })} />
          </label>
          {edit.provider === 'openai' && (
            <label className="check">
              <input type="checkbox" checked={edit.jsonMode} onChange={(e) => setEdit({ ...edit, jsonMode: e.target.checked })} />
              JSON 모드 사용(response_format). 로컬 서버가 오류를 내면 끄세요.
            </label>
          )}
          <p className="notice">API 키는 이 브라우저(localStorage)에만 저장되고, 이미지 분석 때 해당 서비스로만 직접 전송됩니다. 공용 PC에서는 쓰지 마세요.</p>
          <div className="row">
            <button
              className="primary"
              onClick={() => {
                actions.saveModel(edit);
                setEdit(null);
              }}
            >
              저장
            </button>
            <button disabled={busy} onClick={() => runTest(edit)}>저장 전 테스트</button>
            <button onClick={() => setEdit(null)}>취소</button>
          </div>
          {test?.id === edit.id && <pre className={test.ok ? 'ok' : 'error'}>{test.ok ? '성공! 응답:\n' : '실패: '}{test.text}</pre>}
        </div>
      )}

      <h3>어떤 모델을 써야 하나요?</h3>
      <div className="guide">
        <p><b>꼭 필요한 조건</b></p>
        <ul>
          <li><b>이미지 입력(비전, 멀티모달)을 지원하는 모델</b>이어야 합니다. 텍스트 전용 모델은 사진을 볼 수 없습니다. 모델 설명에 vision, image input, multimodal, VL 같은 표시가 있는지 확인하세요.</li>
          <li><b>JSON으로 답할 수 있어야</b> 합니다. 구조화 출력(JSON 스키마)이나 JSON 모드를 지원하면 실패가 거의 없습니다. 지원하지 않아도 앱이 응답에서 JSON을 찾아 검증하고, 실패하면 한 번 다시 요청하고, 그래도 안 되면 공식으로 만든 캐릭터가 그대로 남습니다.</li>
          <li>캐릭터 이름과 소개를 한국어로 쓰므로 <b>한국어를 잘하는 모델</b>이 좋습니다.</li>
          <li>웹앱은 브라우저에서 직접 호출하므로 서비스가 <b>브라우저 호출(CORS)</b>을 허용해야 합니다. 막혀 있으면 데스크톱 앱(Tauri) 빌드나 로컬 모델을 쓰세요.</li>
        </ul>
        <p><b>고르는 기준</b></p>
        <table className="kv">
          <thead>
            <tr><th>상황</th><th>추천</th></tr>
          </thead>
          <tbody>
            <tr><td>품질 우선</td><td>Anthropic Claude (예: <code>claude-opus-5-5</code>, 비용을 줄이려면 <code>claude-haiku-5-5</code>), OpenAI·Google의 최신 비전 모델</td></tr>
            <tr><td>비용 우선(장당 아주 저렴)</td><td>각 회사의 소형·고속 비전 모델(Haiku, Flash, mini 계열). 이 작업은 분류와 짧은 글쓰기라 소형 모델로도 충분합니다.</td></tr>
            <tr><td>무료·오프라인·개인정보 우선</td><td>Ollama 로컬 비전 모델(예: qwen2.5vl, llama3.2-vision, gemma3, llava). 사진이 내 컴퓨터 밖으로 나가지 않습니다. 8GB 이상 VRAM 권장.</td></tr>
            <tr><td>여러 모델을 한 키로 비교</td><td>OpenRouter 같은 OpenAI 호환 게이트웨이(종류: OpenAI 호환, 주소: 게이트웨이의 /v1)</td></tr>
          </tbody>
        </table>
        <p className="muted">모델 이름은 자주 바뀝니다. 각 서비스의 모델 목록에서 이미지 입력을 지원하는 모델 이름을 그대로 붙여 넣으세요. 등록 후 '연결 테스트'로 양식에 맞게 답하는지 확인할 수 있습니다.</p>
        <p><b>Ollama 브라우저 허용 예</b></p>
        <pre>{'# macOS / Linux\nOLLAMA_ORIGINS="*" ollama serve\n# Windows (PowerShell)\n$env:OLLAMA_ORIGINS="*"; ollama serve\n\nollama pull qwen2.5vl'}</pre>
      </div>
      <h3>데이터</h3>
      <p className="muted">캐릭터와 설정은 이 기기의 브라우저에만 저장돼요. 예전 버전(카드 배틀)의 사진 카드는 처음 실행할 때 새 캐릭터로 옮겨 왔어요.</p>
      <button
        className="danger"
        onClick={async () => {
          if (confirm('예전 버전의 카드·덱·규칙·저장한 대전 데이터를 지울까요? 새 캐릭터는 지워지지 않아요.')) {
            await actions.clearOldData();
            alert('예전 데이터를 지웠어요.');
          }
        }}
      >
        예전 버전 데이터 지우기
      </button>
      <p className="muted small">
        아트포지 v{__APP_VERSION__} ({__BUILD_SHA__}, {__BUILD_DATE__}) · AGPL-3.0 오픈소스 ·{' '}
        <a href="https://github.com/soulfactorx/artforge" target="_blank" rel="noreferrer">
          소스 코드
        </a>
      </p>
    </div>
  );
}
