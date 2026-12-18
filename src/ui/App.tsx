// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react';
import { actions, loadAll, useApp } from '../store/store';
import { ForgePage } from './ForgePage';
import { HeroesPage } from './HeroesPage';
import { InstallButton } from './InstallButton';
import { PlayPage } from './PlayPage';
import { RulesPage } from './RulesPage';
import { SettingsPage } from './SettingsPage';

type Page = 'play' | 'heroes' | 'forge' | 'rules' | 'settings';
const NAV: { id: Page; label: string }[] = [
  { id: 'play', label: '⚔ 대전' },
  { id: 'heroes', label: '🃏 캐릭터' },
  { id: 'forge', label: '📷 만들기' },
  { id: 'rules', label: '📖 규칙' },
  { id: 'settings', label: '⚙ 설정' },
];
const fromHash = (): Page => {
  const h = location.hash.slice(1) as Page;
  return NAV.some((n) => n.id === h) ? h : 'play';
};

export function App() {
  const app = useApp();
  const [page, setPage] = useState<Page>(fromHash);
  useEffect(() => {
    void loadAll();
    const onHash = () => setPage(fromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    document.body.classList.toggle('on-play', page === 'play');
  }, [page]);
  const go = (p: Page) => {
    setPage(p);
    history.replaceState(null, '', `#${p}`);
    window.scrollTo(0, 0);
  };

  if (!app.loaded) return <div className="page center">불러오는 중…</div>;

  return (
    <div className="app">
      <header>
        <div className="brand">
          <b>아트포지</b> <span className="muted small">3인 지휘전 · v{__APP_VERSION__}</span>
          <InstallButton />
        </div>
        <nav>
          {NAV.map((n) => (
            <button key={n.id} className={page === n.id ? 'on' : ''} onClick={() => go(n.id)}>
              {n.label}
            </button>
          ))}
        </nav>
      </header>
      {app.migrated > 0 && (
        <div className="notice">
          예전 버전의 사진 카드 {app.migrated}장을 새 캐릭터로 옮겨 왔어요. 스탯은 새 규칙으로 다시 정했어요.{' '}
          <button onClick={() => actions.dismissMigrated()}>확인</button>
        </div>
      )}
      <main>
        {/* 대전 화면은 다른 메뉴를 봐도 진행 상태가 남도록 항상 그려 둡니다 */}
        <div hidden={page !== 'play'}>
          <PlayPage />
        </div>
        {page === 'heroes' && <HeroesPage onForge={() => go('forge')} onPlay={() => go('play')} />}
        {page === 'forge' && <ForgePage onDone={() => go('heroes')} />}
        {page === 'rules' && <RulesPage />}
        {page === 'settings' && <SettingsPage />}
      </main>
    </div>
  );
}
