import { useState } from 'react';
import { detectPlatform, INSTALL_GUIDE, promptInstall, useInstall, type Platform } from './install';

export function InstallButton() {
  const { installed, canPrompt } = useInstall();
  const [guide, setGuide] = useState(false);
  if (installed) return null;

  return (
    <>
      <button
        className="install-btn"
        onClick={async () => {
          if (canPrompt && (await promptInstall())) return;
          setGuide(true);
        }}
      >
        📲 웹앱 설치
      </button>
      {guide && <InstallGuide onClose={() => setGuide(false)} />}
    </>
  );
}

function InstallGuide({ onClose }: { onClose: () => void }) {
  const mine = detectPlatform();
  const order: Platform[] = [mine, ...(['ios', 'android', 'desktop', 'mac-safari', 'firefox-desktop', 'in-app'] as Platform[]).filter((p) => p !== mine)];
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal install-guide" onClick={(e) => e.stopPropagation()}>
        <h3>웹앱으로 설치하기</h3>
        <p className="muted">설치하면 홈 화면이나 바탕화면에서 앱처럼 열리고, 인터넷이 없어도 실행됩니다. 이 브라우저는 설치 창을 바로 띄울 수 없어서 방법을 안내해 드려요.</p>
        {order.map((p, i) => (
          <details key={p} open={i === 0}>
            <summary>
              {INSTALL_GUIDE[p].title} {i === 0 && <span className="tag">지금 쓰는 기기</span>}
            </summary>
            <ol>
              {INSTALL_GUIDE[p].steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </details>
        ))}
        <div className="row">
          <button className="primary" onClick={onClose}>확인</button>
        </div>
      </div>
    </div>
  );
}
