// 웹앱 설치: beforeinstallprompt를 지원하는 브라우저(Chrome, Edge, 삼성 인터넷 등)는 바로 설치 창을 띄우고,
// 지원하지 않는 브라우저(iOS, Safari, Firefox)는 브라우저별 '홈 화면에 추가' 안내를 보여 줍니다.
import { useSyncExternalStore } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function standalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: window-controls-overlay)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** 앱이 그려지기 전에 불러서 이벤트를 놓치지 않게 합니다 */
export function initInstall() {
  installed = standalone();
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferred = null;
    emit();
  });
  window.matchMedia?.('(display-mode: standalone)').addEventListener?.('change', () => {
    installed = standalone();
    emit();
  });
}

export interface InstallState {
  installed: boolean;
  canPrompt: boolean;
}

let snapshot: InstallState = { installed: false, canPrompt: false };
function getSnapshot(): InstallState {
  if (snapshot.installed !== installed || snapshot.canPrompt !== !!deferred) snapshot = { installed, canPrompt: !!deferred };
  return snapshot;
}

export function useInstall(): InstallState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getSnapshot,
  );
}

/** 설치 창을 띄웁니다. 띄울 수 없으면 false */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const e = deferred;
  deferred = null;
  emit();
  await e.prompt();
  const choice = await e.userChoice.catch(() => ({ outcome: 'dismissed' as const }));
  if (choice.outcome === 'accepted') installed = true;
  emit();
  return true;
}

export type Platform = 'ios' | 'android' | 'mac-safari' | 'firefox-desktop' | 'desktop' | 'in-app';

export function detectPlatform(ua = navigator.userAgent): Platform {
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  if (/KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\//i.test(ua)) return 'in-app';
  if (ios) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  if (/Firefox/i.test(ua)) return 'firefox-desktop';
  if (/Safari/i.test(ua) && !/Chrome|Chromium|Edg/i.test(ua)) return 'mac-safari';
  return 'desktop';
}

export const INSTALL_GUIDE: Record<Platform, { title: string; steps: string[] }> = {
  ios: {
    title: 'iPhone · iPad',
    steps: [
      'Safari(또는 iOS 16.4 이상의 Chrome·Edge)에서 이 페이지를 엽니다.',
      '화면 아래(아이패드는 위)의 공유 버튼 □↑ 을 누릅니다.',
      '목록을 내려 "홈 화면에 추가"를 누르고, 오른쪽 위 "추가"를 누릅니다.',
    ],
  },
  android: {
    title: 'Android',
    steps: [
      'Chrome 또는 삼성 인터넷에서 이 페이지를 엽니다.',
      '오른쪽 위(삼성 인터넷은 아래) 메뉴 ⋮ / ≡ 를 누릅니다.',
      '"앱 설치" 또는 "홈 화면에 추가"를 누릅니다.',
      'Firefox는 메뉴 ⋮ → "설치"(또는 "홈 화면에 추가")를 누릅니다.',
    ],
  },
  'mac-safari': {
    title: 'Mac Safari',
    steps: ['메뉴 막대의 "파일" → "Dock에 추가…"를 누릅니다(macOS Sonoma 이상).', '또는 Chrome·Edge로 열면 주소창 오른쪽의 설치 아이콘으로 설치할 수 있습니다.'],
  },
  'firefox-desktop': {
    title: 'PC Firefox',
    steps: ['PC용 Firefox는 웹앱 설치를 지원하지 않습니다.', 'Chrome 또는 Edge로 이 주소를 열고, 주소창 오른쪽의 설치 아이콘이나 이 버튼을 누르세요.'],
  },
  desktop: {
    title: 'PC (Chrome · Edge · Whale)',
    steps: [
      '주소창 오른쪽의 설치 아이콘(모니터에 ↓ 모양)을 누릅니다.',
      '보이지 않으면 메뉴 ⋮ → "전송, 저장, 공유" → "페이지를 앱으로 설치"(Edge는 "앱" → "이 사이트를 앱으로 설치")를 누릅니다.',
      '페이지를 막 열었다면 잠시 둘러본 뒤 다시 눌러 보세요. 브라우저가 설치 가능 여부를 확인하는 데 시간이 걸릴 수 있습니다.',
    ],
  },
  'in-app': {
    title: '앱 안의 브라우저(카카오톡, 네이버, 인스타그램 등)',
    steps: ['앱 안의 브라우저에서는 설치할 수 없습니다.', '메뉴에서 "다른 브라우저로 열기"(Safari·Chrome)를 고른 뒤 다시 설치해 주세요.'],
  },
};
