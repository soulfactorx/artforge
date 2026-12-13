import { useEffect, useRef, useState } from 'react';
import { installBack, isBackPopping, setHashQuiet, setRootBack } from './back';
import { loadAll, useApp } from '../store/store';
import { loadUsage } from '../store/usage';
import { attachFxCanvas } from '../fx/effects';
import { loadBattleSaves, useBattleSaves } from '../store/battleSave';
import { line as saveLine } from './SavedBattles';
import { UsageToast } from './UsageToast';
import { SettingsPage } from './SettingsPage';
import { BattlePage } from './BattlePage';
import { AdventurePage } from './AdventurePage';
import { CollectionPage } from './CollectionPage';
import { DeckPage } from './DeckPage';
import { ForgePage } from './ForgePage';
import { GuidePage } from './GuidePage';
import { HowToPage } from './HowToPage';
import { PlayersPage } from './PlayersPage';
import { ModelsPage } from './ModelsPage';
import { RulesPage } from './RulesPage';
import { SquadPage } from './SquadPage';
import { DuelPage } from './DuelPage';
import { InstallButton } from './InstallButton';
import { getSettings, useSettings } from '../store/settings';
import { setDesignProfile } from '../engine/designer';

export type Page = 'home' | 'forge' | 'collection' | 'decks' | 'battle' | 'adventure' | 'rules' | 'models' | 'guide' | 'howto' | 'players' | 'settings' | 'squad' | 'duel';

/** 실험실을 켜야 보이는 메뉴 */
const LAB_PAGES: Page[] = ['rules', 'adventure', 'squad', 'duel'];

const NAV: { id: Page; label: string }[] = [
  { id: 'home', label: '홈' },
  { id: 'howto', label: '게임 설명' },
  { id: 'forge', label: '카드 만들기' },
  { id: 'collection', label: '컬렉션' },
  { id: 'decks', label: '덱' },
  { id: 'battle', label: '대전' },
  { id: 'adventure', label: '모험' },
  { id: 'squad', label: '진형 대전' },
  { id: 'duel', label: '한 장 대결' },
  { id: 'players', label: '플레이어' },
  { id: 'rules', label: '규칙' },
  { id: 'models', label: 'AI 모델' },
  { id: 'guide', label: '공식 안내' },
  { id: 'settings', label: '설정' },
];

export function App() {
  const app = useApp();
  const { lab } = useSettings();
  setDesignProfile(lab ? 'lab' : 'core');
  const [page, setPage] = useState<Page>(() => {
    const h = location.hash.slice(1) as Page;
    return NAV.some((n) => n.id === h) ? h : 'home';
  });
  useEffect(() => {
    if (!lab && LAB_PAGES.includes(page)) setPage('home');
  }, [lab, page]);
  useEffect(() => {
    void loadAll();
    void loadUsage();
    void loadBattleSaves();
  }, []);
  // 지나온 페이지(뒤로 가기로 돌아갈 곳). 주소 기록은 back.ts가 관리하므로 여기서 직접 쌓습니다
  const trail = useRef<Page[]>([]);
  const prevPage = useRef(page);
  const backing = useRef(false);
  useEffect(() => {
    if (prevPage.current !== page) {
      const t = trail.current;
      if (backing.current) backing.current = false; // 뒤로 가기로 온 경우는 쌓지 않음
      else t.push(prevPage.current);
      if (t.length > 30) t.shift();
      prevPage.current = page;
    }
    setHashQuiet(page);
    // 가로로 밀리는 메뉴(좁은 화면)에서 지금 페이지 버튼이 보이게
    document.querySelector('header nav button.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [page]);
  // 스마트폰 뒤로 가기: 떠 있는 창·고르기 취소(back.ts)가 없으면 이전 페이지로, 홈이면 종료 안내
  useEffect(() => {
    installBack();
  }, []);
  useEffect(() => {
    setRootBack(() => {
      const t = trail.current;
      let prev = t.pop();
      while (prev && (prev === page || (!lab && LAB_PAGES.includes(prev)))) prev = t.pop();
      if (!prev) {
        if (page === 'home') return false;
        prev = 'home';
      }
      backing.current = true;
      setPage(prev);
      return true;
    });
    return () => setRootBack(null);
  }, [page, lab]);
  // 주소창에서 #페이지를 직접 바꾼 경우도 화면에 반영
  useEffect(() => {
    const onHash = () => {
      if (isBackPopping()) return;
      const h = location.hash.slice(1) as Page;
      setPage(NAV.some((n) => n.id === h) ? h : 'home');
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // 대전 중에 위 메뉴를 누르면 한 번 묻습니다(실수로 눌러 판이 사라진 것처럼 보이지 않게)
  const [leaveTo, setLeaveTo] = useState<Page | null>(null);
  const navTo = (p: Page) => {
    if (p !== page && document.body.classList.contains('in-battle')) setLeaveTo(p);
    else setPage(p);
  };

  if (!app.loaded) return <div className="page center">불러오는 중…</div>;

  return (
    <div className="app">
      <header>
        <div className="logo" onClick={() => navTo('home')}>
          🃏 아트포지 <small>ArtForge</small>
          <span className="version" title={`빌드 ${__BUILD_SHA__} · ${__BUILD_DATE__}`}>v{__APP_VERSION__}</span>
        </div>
        <nav>
          {NAV.filter((n) => lab || !LAB_PAGES.includes(n.id)).map((n) => (
            <button key={n.id} className={page === n.id ? 'on' : ''} onClick={() => navTo(n.id)}>
              {n.label}
            </button>
          ))}
        </nav>
        <InstallButton />
      </header>
      {leaveTo && (
        <div className="modal-bg" onClick={() => setLeaveTo(null)}>
          <div className="modal center" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420 }}>
            <h2>대전을 잠시 떠날까요?</h2>
            <p className="small">지금 판은 자동 저장돼서 대전 화면의 “이어하기”로 돌아올 수 있어요. 튜토리얼은 처음부터 다시 해요.</p>
            <div className="row center">
              <button onClick={() => setLeaveTo(null)}>계속 대전</button>
              <button className="primary" onClick={() => { setPage(leaveTo); setLeaveTo(null); }}>떠나기</button>
            </div>
          </div>
        </div>
      )}
      <main key={lab ? 'lab' : 'core'}>
        {page === 'home' && <Home go={setPage} />}
        {page === 'forge' && <ForgePage go={setPage} />}
        {page === 'collection' && <CollectionPage />}
        {page === 'decks' && <DeckPage />}
        {page === 'battle' && <BattlePage go={setPage} />}
        {page === 'adventure' && lab && <AdventurePage go={setPage} />}
        {page === 'rules' && lab && <RulesPage />}
        {page === 'squad' && lab && <SquadPage />}
        {page === 'duel' && lab && <DuelPage />}
        {page === 'models' && <ModelsPage />}
        {page === 'guide' && <GuidePage />}
        {page === 'howto' && <HowToPage go={setPage} />}
        {page === 'players' && <PlayersPage go={setPage} />}
        {page === 'settings' && <SettingsPage go={setPage} />}
      </main>
      <UsageToast />
      <canvas className="fx-canvas" ref={attachFxCanvas} aria-hidden="true" />
      <footer>
        아트포지 v{__APP_VERSION__} ({__BUILD_SHA__}) · AGPL-3.0 오픈소스 ·{' '}
        <a href="https://github.com/soulfactorx/artforge" target="_blank" rel="noreferrer">소스 코드</a> · 모든 데이터는 이 기기에만 저장됩니다.
      </footer>
    </div>
  );
}

function Home({ go }: { go: (p: Page) => void }) {
  const app = useApp();
  const { auto } = useBattleSaves();
  return (
    <div className="page home">
      {auto && (
        <button className="resume-banner" onClick={() => go('battle')}>
          <span className="resume-title">▶ 하던 대전 이어하기</span>
          <span className="resume-info">{saveLine(auto)}</span>
        </button>
      )}
      <h1>내 사진이 카드가 된다</h1>
      <p>사진이나 그림을 올리면 카드가 되고, 그 카드로 덱을 짜서 1:1 턴제 배틀을 합니다. 모든 카드는 같은 예산 공식을 거치므로 이기는 건 좋은 사진이 아니라 좋은 덱과 판단입니다.</p>
      <div className="home-steps">
        <button onClick={() => go('forge')}>
          <span>①</span> 카드 만들기<small>AI 없이 공식 모드로도 OK</small>
        </button>
        <button onClick={() => go('decks')}>
          <span>②</span> 덱 짜기<small>자동 완성 지원 · 내 덱 {app.decks.length}개</small>
        </button>
        <button onClick={() => go('battle')}>
          <span>③</span> 대전하기<small>AI 대전 · 핫시트 2인</small>
        </button>
        {getSettings().lab && (
          <button onClick={() => go('adventure')}>
            <span>🧪</span> 모험하기<small>실험실 · 갈림길 지도 · 사건 · 보스</small>
          </button>
        )}
        {getSettings().lab && (
          <button onClick={() => go('squad')}>
            <span>🧪</span> 진형 대전<small>실험실 · 리더 없이 3줄 진형</small>
          </button>
        )}
        {getSettings().lab && (
          <button onClick={() => go('duel')}>
            <span>🧪</span> 한 장 대결<small>실험실 · 캐릭터 한 장씩 맞대결</small>
          </button>
        )}
      </div>
      <p className="muted">
        처음이라면 <button className="link" onClick={() => go('howto')}>게임 설명</button>부터 읽어 보세요. 사진 없이 바로 해 보고 싶다면 '대전'에서 샘플 덱을 고르세요. AI로 더 똑똑하게 카드를 만들고 싶다면 <button className="link" onClick={() => go('models')}>AI 모델 등록</button>.
      </p>
    </div>
  );
}
