// 기기 설정(localStorage): 배경, 이펙트·사운드, 디버그 모드
import { useSyncExternalStore } from 'react';

export interface Settings {
  /** 배경 프리셋 id 또는 'custom:<id>' */
  background: string;
  /** 배경을 어둡게 덮는 정도 0..0.9 */
  bgDim: number;
  effects: boolean;
  /** 이펙트 세기 0.5..1.5 */
  fxIntensity: number;
  screenShake: boolean;
  sound: boolean;
  volume: number;
  debug: boolean;
  showTokenToast: boolean;
  /** 실험실: 확장 기능(룰 편집기·룰 모듈·주사위·모험 모드·예전 카드 체계)을 켭니다 */
  lab: boolean;
  /** 판 안 추천 행동 힌트(처음 10판 동안 켜짐) */
  hints: boolean;
  /** 지금까지 끝낸 대전 수(힌트 자동 끄기용) */
  gamesPlayed: number;
  /** 끝낸 연습 전투(1~3) */
  tutorialDone: number;
}

export const DEFAULT_SETTINGS: Settings = {
  background: 'night',
  bgDim: 0.45,
  effects: true,
  fxIntensity: 1,
  screenShake: true,
  sound: true,
  volume: 0.6,
  debug: false,
  showTokenToast: true,
  lab: false,
  hints: true,
  gamesPlayed: 0,
  tutorialDone: 0,
};

const KEY = 'artforge.settings.v1';
let settings: Settings = load();
const listeners = new Set<() => void>();

function load(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function getSettings() {
  return settings;
}

export function updateSettings(p: Partial<Settings>) {
  settings = { ...settings, ...p };
  localStorage.setItem(KEY, JSON.stringify(settings));
  listeners.forEach((l) => l());
}

export function useSettings(): Settings {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => settings,
  );
}
