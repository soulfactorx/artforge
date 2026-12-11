// 설정: 배경, 이펙트·사운드, 디버그, 저장소 사용량, 전체 내보내기·가져오기
import { useEffect, useState } from 'react';
import { fmtBytes, storageReport, type StorageItem } from '../store/storage';
import { updateSettings, useSettings } from '../store/settings';
import type { Page } from './App';
import { useRef } from 'react';
import { SetBackupBox } from './SetBackupBox';
import { burst, EFFECT_IDS, EFFECT_LABEL } from '../fx/effects';
import { playSound, SOUND_IDS, SOUND_LABEL } from '../fx/sound';
import { actions, useApp } from '../store/store';
import { newId } from '../engine/designer';
import { backgroundCss, BG_PRESETS, fileToBackground } from './backgrounds';

export function SettingsPage({ go }: { go: (p: Page) => void }) {
  const st = useSettings();
  return (
    <div className="page settings">
      <h2>설정</h2>
      <div className="box">
        <h3>대전 도움</h3>
        <label className="check">
          <input type="checkbox" checked={st.hints} onChange={(e) => updateSettings({ hints: e.target.checked })} />
          추천 행동 힌트 보이기 <small>(처음 10판 동안 자동으로 켜져 있어요. 지금 {st.gamesPlayed}판)</small>
        </label>
        <p className="muted small">
          연습 전투 {st.tutorialDone}/3 완료 ·{' '}
          <button className="link" onClick={() => { updateSettings({ tutorialDone: 0 }); go('home'); }}>연습 전투 처음부터 다시</button>
        </p>
      </div>
      <BackgroundBox />
      <FxBox />
      <div className="box lab-box">
        <h3>🧪 실험실</h3>
        <p className="small">
          확장팩으로 미뤄 둔 기능을 켭니다: 규칙 편집기와 프리셋, 룰 모듈(주사위·동시 굴림·역전 보정), 모험 모드, 대전 방식(진화형·제물 소환형·대지 자원형),
          예전 카드 체계(키워드 10종, 리더 스킬, 전열·후열)와 예전 샘플 카드·덱. 켜도 내 카드와 덱은 그대로예요.
        </p>
        <label className="check">
          <input type="checkbox" checked={st.lab} onChange={(e) => updateSettings({ lab: e.target.checked })} />
          실험실 기능 켜기
        </label>
        {st.lab && <p className="muted small">켜져 있어요. 위쪽 메뉴에 '규칙'과 '모험'이 생기고, 새로 만드는 카드는 예전 카드 체계로 만들어집니다.</p>}
      </div>
      <div className="box">
        <h3>알림·개발</h3>
        <label className="check">
          <input type="checkbox" checked={st.showTokenToast} onChange={(e) => updateSettings({ showTokenToast: e.target.checked })} />
          AI 모델을 부를 때마다 토큰 사용량 알림 보이기
        </label>
        <p className="muted small">
          일자·시간·용도·모델별 집계와 전체 로그는 <button className="link" onClick={() => go('models')}>AI 모델</button> 화면 아래에 있어요.
        </p>
        <label className="check">
          <input type="checkbox" checked={st.debug} onChange={(e) => updateSettings({ debug: e.target.checked })} />
          디버그 모드 <small>(대전 화면에 상태·AI 판단 점수·치트 도구를 보여 줍니다. 연습·점검용)</small>
        </label>
      </div>
      <SetBackupBox />
      <StorageBox />
    </div>
  );
}

function FxBox() {
  const st = useSettings();
  const at = (e: React.MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top - 20 };
  };
  return (
    <div className="box">
      <h3>효과·사운드</h3>
      <div className="row wrap">
        <label className="check">
          <input type="checkbox" checked={st.effects} onChange={(e) => updateSettings({ effects: e.target.checked })} />
          배틀 이펙트
        </label>
        <label className="check">
          <input type="checkbox" checked={st.screenShake} onChange={(e) => updateSettings({ screenShake: e.target.checked })} />
          화면 흔들림
        </label>
        <label className="check">
          <input type="checkbox" checked={st.sound} onChange={(e) => updateSettings({ sound: e.target.checked })} />
          효과음
        </label>
      </div>
      <label>
        이펙트 세기 {Math.round(st.fxIntensity * 100)}%
        <input type="range" min={0.5} max={1.5} step={0.1} value={st.fxIntensity} onChange={(e) => updateSettings({ fxIntensity: Number(e.target.value) })} />
      </label>
      <label>
        음량 {Math.round(st.volume * 100)}%
        <input type="range" min={0} max={1} step={0.05} value={st.volume} onChange={(e) => updateSettings({ volume: Number(e.target.value) })} />
      </label>
      <p className="small">이펙트 미리보기</p>
      <div className="row wrap fx-tests">
        {EFFECT_IDS.filter((id) => id !== 'none').map((id) => (
          <button key={id} className="small" onClick={(e) => { const p = at(e); burst(id, p.x, p.y, '#ffd27a', st.fxIntensity); }}>
            {EFFECT_LABEL[id]}
          </button>
        ))}
      </div>
      <p className="small">효과음 미리보기</p>
      <div className="row wrap fx-tests">
        {SOUND_IDS.filter((id) => id !== 'none').map((id) => (
          <button key={id} className="small" onClick={() => playSound(id, st.volume)}>
            🔊 {SOUND_LABEL[id]}
          </button>
        ))}
      </div>
      <p className="muted small">
        기본값은 카드 종류에 따라 정해져요: 캐릭터는 베기, 소환수는 할퀴기, 토큰은 충격, 장비는 반짝임과 금속음, 주문은 속성(불·물·숲·빛·어둠·강철·무)에 맞춘 효과. 카드마다 바꾸려면 컬렉션에서 카드를 눌러 “이펙트·사운드”를 고르세요. 효과음은 녹음 파일 없이 브라우저에서 바로 합성합니다.
      </p>
    </div>
  );
}

function StorageBox() {
  const [rep, setRep] = useState<Awaited<ReturnType<typeof storageReport>> | null>(null);
  const [msg, setMsg] = useState('');
  const app = useApp();
  const refresh = () => void storageReport().then(setRep);
  // 카드·배경 등 데이터가 바뀌면 잠시 뒤(저장이 끝난 뒤) 다시 계산
  useEffect(() => {
    const t = setTimeout(refresh, 400);
    return () => clearTimeout(t);
  }, [app]);
  return (
    <div className="box">
      <h3>저장소 사용량</h3>
      {!rep ? (
        <p className="muted">계산 중…</p>
      ) : (
        <>
          <p>
            아트포지 데이터 <b>{fmtBytes(rep.total)}</b>
            {rep.usage !== undefined && rep.quota ? ` · 이 사이트 전체 사용 ${fmtBytes(rep.usage)} / 브라우저가 허용한 공간 약 ${fmtBytes(rep.quota)} (${((rep.usage / rep.quota) * 100).toFixed(2)}%)` : ''}
          </p>
          {rep.usage !== undefined && rep.quota ? (
            <div className="meter"><div style={{ width: `${Math.min(100, Math.max(0.5, (rep.usage / rep.quota) * 100))}%` }} /></div>
          ) : null}
          <table className="kv">
            <tbody>
              {rep.items.map((i: StorageItem) => (
                <tr key={i.key}>
                  <th>{i.label}</th>
                  <td>{fmtBytes(i.bytes)}{i.count !== undefined ? ` · ${i.count.toLocaleString()}개` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">
            모든 데이터는 이 브라우저 안(IndexedDB·로컬 저장소)에만 있습니다. 브라우저 데이터를 지우면 함께 지워지니 전체 내보내기로 백업해 두세요.
            {rep.persisted ? ' 이 브라우저는 저장 공간을 “영구 보관”으로 지정했습니다.' : ''}
          </p>
          <div className="row">
            <button onClick={refresh}>다시 계산</button>
            {rep.persisted === false && navigator.storage?.persist && (
              <button
                onClick={async () => {
                  const ok = await navigator.storage.persist();
                  setMsg(ok ? '영구 보관으로 지정됐어요. 브라우저가 공간이 부족해도 자동으로 지우지 않습니다.' : '브라우저가 영구 보관을 허락하지 않았어요(웹앱으로 설치하면 허락되는 경우가 많아요).');
                  refresh();
                }}
              >
                영구 보관 요청
              </button>
            )}
          </div>
          {msg && <p className="notice small">{msg}</p>}
        </>
      )}
    </div>
  );
}

function BackgroundBox() {
  const st = useSettings();
  const app = useApp();
  const fileRef = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState('');
  const tiles = [
    ...BG_PRESETS.map((b) => ({ id: b.id, name: b.name, custom: false })),
    ...app.backgrounds.map((b) => ({ id: `custom:${b.id}`, name: b.name, custom: true, raw: b.id })),
  ];
  return (
    <div className="box">
      <h3>대전 배경</h3>
      <div className="bg-grid">
        {tiles.map((t) => (
          <div key={t.id} className={`bg-tile ${st.background === t.id ? 'on' : ''}`} onClick={() => updateSettings({ background: t.id })}>
            <div className="bg-swatch" style={{ background: `linear-gradient(rgba(0,0,0,${st.bgDim}), rgba(0,0,0,${st.bgDim})), ${backgroundCss(t.id, app.backgrounds)}` }} />
            <span>{t.name}</span>
            {'raw' in t && (
              <button
                className="link"
                onClick={(e) => {
                  e.stopPropagation();
                  if (st.background === t.id) updateSettings({ background: 'night' });
                  actions.deleteBackground(t.raw as string);
                }}
              >
                삭제
              </button>
            )}
          </div>
        ))}
        <div className="bg-tile add" onClick={() => fileRef.current?.click()}>
          <div className="bg-swatch">＋</div>
          <span>내 그림 올리기</span>
        </div>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          setErr('');
          try {
            const dataUrl = await fileToBackground(f);
            const id = newId('bg');
            actions.addBackground({ id, name: f.name.replace(/\.[^.]+$/, '').slice(0, 20) || '내 배경', dataUrl });
            updateSettings({ background: `custom:${id}` });
          } catch (x) {
            setErr((x as Error).message);
          }
        }}
      />
      {err && <p className="error">{err}</p>}
      <label>
        배경 어둡게 {Math.round(st.bgDim * 100)}% <small>(카드와 글자가 잘 보이도록)</small>
        <input type="range" min={0} max={85} value={Math.round(st.bgDim * 100)} onChange={(e) => updateSettings({ bgDim: Number(e.target.value) / 100 })} />
      </label>
      <p className="muted small">올린 그림은 긴 변 1920px로 줄이고 촬영 정보(EXIF)를 지운 뒤 이 기기에만 저장합니다.</p>
    </div>
  );
}
